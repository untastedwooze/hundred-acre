from datetime import date

import pytest
from fastapi.testclient import TestClient

from hundred_acre.main import app
from hundred_acre.market.adjustments import sync_corporate_actions
from hundred_acre.market.api import get_lake, get_market_engine
from hundred_acre.market.delistings import record_spinoff, set_delisting_outcome, sync_delistings
from hundred_acre.market.source import BarData, Dividend, FakeMarketDataSource, Split, TickerRecord
from market_helpers import load_daily_bars

D1, D2, D3, D4 = (date(2026, 11, d) for d in (2, 3, 4, 5))


@pytest.fixture
def client(market_engine, lake):
    app.dependency_overrides[get_market_engine] = lambda: market_engine
    app.dependency_overrides[get_lake] = lambda: lake
    yield TestClient(app)
    app.dependency_overrides.clear()


@pytest.fixture
def world(market_engine, lake):
    """NVDA (split, revised split, dividend), PARENT/CHILD spinoff, DEAD delisted after D2, LONE with nothing."""
    source = FakeMarketDataSource()
    source.tickers_ = [
        TickerRecord("NVDA", "Nvidia", "CS", "stocks", "F1"),
        TickerRecord("PARENT", "Parent", "CS", "stocks", "F2"),
        TickerRecord("CHILD", "Child", "CS", "stocks", "F3"),
        TickerRecord("LONE", "Lone", "CS", "stocks", "F5"),
        TickerRecord("DEAD", "Dead Co", "CS", "stocks", "F4", active=False, delisted_date=D2),
    ]
    px = lambda t: BarData(t, 10.0, 10.0, 10.0, 10.0, 100.0, 10.0, 1)
    live = [px(t) for t in ("NVDA", "PARENT", "CHILD", "LONE")]
    ids = {}
    for d in (D1, D2, D3, D4):
        source.grouped_daily_bars[d] = live + ([px("DEAD")] if d <= D2 else [])
        ids |= load_daily_bars(source, d, engine=market_engine, lake=lake).security_ids
    source.split_list = [Split("NVDA", D2, 1, 4, id="s1"), Split("NVDA", D3, 1, 10, id="s2")]
    source.dividend_list = [Dividend("NVDA", D4, 0.5, id="d1", dividend_type="CD")]
    sync_corporate_actions(source, D1, engine=market_engine, lake=lake)
    source.split_list[1] = Split("NVDA", D3, 1, 5, id="s2")  # revised 10-for-1 -> 5-for-1
    sync_corporate_actions(source, D1, engine=market_engine, lake=lake)
    record_spinoff(market_engine, parent_id=ids["PARENT"], child_id=ids["CHILD"], ratio=0.25, spin_date=D3)
    sync_delistings(market_engine, lake)
    return ids


def actions(client, security_id):
    r = client.get(f"/api/market/securities/{security_id}/corporate-actions")
    assert r.status_code == 200
    return r.json()


def test_current_revisions_only_newest_first(client, world):
    assert actions(client, world["NVDA"]) == [
        {"kind": "dividend", "date": "2026-11-05", "cash_amount": 0.5, "dividend_type": "CD"},
        {"kind": "split", "date": "2026-11-04", "split_from": 1, "split_to": 5},
        {"kind": "split", "date": "2026-11-03", "split_from": 1, "split_to": 4},
    ]


def test_spinoff_appears_from_both_sides(client, world):
    assert actions(client, world["PARENT"]) == [{
        "kind": "spinoff", "date": "2026-11-04", "other_security_id": world["CHILD"],
        "other_ticker": "CHILD", "ratio": 0.25, "role": "parent",
    }]
    assert actions(client, world["CHILD"]) == [{
        "kind": "spinoff", "date": "2026-11-04", "other_security_id": world["PARENT"],
        "other_ticker": "PARENT", "ratio": 0.25, "role": "child",
    }]


def test_delisting_is_a_row(client, market_engine, world):
    assert actions(client, world["DEAD"]) == [{
        "kind": "delisting", "date": "2026-11-03", "outcome": "cash", "cash_per_share": 10.0,
        "target_security_id": None, "target_ticker": None, "ratio": None, "assumed": True,
    }]
    set_delisting_outcome(market_engine, world["DEAD"], convert_to=world["PARENT"], ratio=2.0)
    row = actions(client, world["DEAD"])[0]
    assert (row["outcome"], row["target_security_id"], row["target_ticker"], row["ratio"], row["assumed"]) == (
        "conversion", world["PARENT"], "PARENT", 2.0, False)


def test_unknown_revision_kinds_are_never_shown_as_dividends(client, market_engine, world):
    from sqlalchemy import text
    with market_engine.begin() as conn:
        conn.execute(text("ALTER TABLE corporate_action_revisions DROP CONSTRAINT corporate_action_kind"))
        conn.execute(text(
            "INSERT INTO corporate_action_revisions (kind, source_key, revision, security_id, action_date, cash_amount) "
            "VALUES ('bogus', 'b1', 1, :s, '2026-11-02', 9)"
        ), {"s": world["LONE"]})
    assert actions(client, world["LONE"]) == []


def test_none_is_an_empty_list_and_unknown_id_is_404(client, world):
    assert actions(client, world["LONE"]) == []
    assert client.get("/api/market/securities/987654/corporate-actions").status_code == 404
