from datetime import date

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import text

from hundred_acre.main import app
from hundred_acre.market.api import get_lake, get_market_engine
from hundred_acre.market.quarantine import list_quarantined_bars
from hundred_acre.market.reference import sync_reference
from hundred_acre.market.source import BarData, FakeMarketDataSource, TickerRecord
from market_helpers import load_daily_bars


@pytest.fixture
def client(market_engine, lake):
    app.dependency_overrides[get_market_engine] = lambda: market_engine
    app.dependency_overrides[get_lake] = lambda: lake
    yield TestClient(app)
    app.dependency_overrides.clear()


def load(engine, *records: TickerRecord) -> None:
    source = FakeMarketDataSource()
    source.tickers_ = list(records)
    sync_reference(source, engine)


def search(client, q: str) -> list[dict]:
    r = client.get("/api/market/securities", params={"q": q})
    assert r.status_code == 200
    return r.json()


def test_quarantined_bars_never_contribute(client, market_engine, lake):
    source = FakeMarketDataSource()
    source.tickers_ = [TickerRecord("REAL", "Real Co", "CS", "stocks", "FR")]
    day = date(2026, 11, 2)
    px = lambda t: BarData(t, 1.0, 1.0, 1.0, 1.0, 1.0, 1.0, 1)
    source.grouped_daily_bars[day] = [px("REAL"), px("GHOST")]
    load_daily_bars(source, day, engine=market_engine, lake=lake)
    assert [b.ticker for b in list_quarantined_bars(market_engine)] == ["GHOST"]
    assert search(client, "GHOST") == []
    assert [h["ticker"] for h in search(client, "REAL")] == ["REAL"]


def test_reused_ticker_orders_by_most_recent_period_not_by_id(client, market_engine):
    load(
        market_engine,
        TickerRecord("ZZ", "Earlier Delisted", "CS", "stocks", "EARLY", active=False, delisted_date=date(2005, 1, 1)),
        TickerRecord("ZZ", "Later Delisted", "CS", "stocks", "LATE", active=False, delisted_date=date(2015, 1, 1)),
    )
    assert [h["name"] for h in search(client, "ZZ")] == ["Later Delisted", "Earlier Delisted"]


def test_reused_ticker_orders_by_period_even_when_the_older_security_has_the_higher_id(client, market_engine):
    load(
        market_engine,
        TickerRecord("YY", "Later Delisted", "CS", "stocks", "LATE", active=False, delisted_date=date(2015, 1, 1)),
        TickerRecord("YY", "Earlier Delisted", "CS", "stocks", "EARLY", active=False, delisted_date=date(2005, 1, 1)),
    )
    assert [h["name"] for h in search(client, "YY")] == ["Later Delisted", "Earlier Delisted"]


def test_a_security_with_a_delisting_is_inactive_even_if_its_period_is_open(client, market_engine):
    load(market_engine, TickerRecord("LIVE", "Live Co", "CS", "stocks", "F1"))
    with market_engine.begin() as conn:
        sid = conn.execute(text("SELECT security_id FROM securities LIMIT 1")).scalar_one()
        conn.execute(
            text("INSERT INTO delistings (security_id, delisted_on, outcome, assumed) VALUES (:s, '2026-11-03', 'worthless', false)"),
            {"s": sid},
        )
    [hit] = search(client, "LIVE")
    assert hit["active"] is False
    assert client.get(f"/api/market/securities/{sid}").json()["active"] is False
