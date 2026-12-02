from datetime import date

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import text

from hundred_acre.main import app
from hundred_acre.market.api import get_lake, get_market_engine
from hundred_acre.market.reference import sync_reference
from hundred_acre.market.source import FakeMarketDataSource, TickerRecord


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


def test_ticker_prefix_finds_the_security_with_its_details(client, market_engine):
    load(market_engine, TickerRecord("AAPL", "Apple Inc.", "CS", "stocks", "F1"), TickerRecord("MSFT", "Microsoft", "CS", "stocks", "F2"))
    [hit] = search(client, "aap")
    assert hit["ticker"] == "AAPL" and hit["name"] == "Apple Inc." and hit["type"] == "common_stock"
    assert hit["matched_ticker"] is None and hit["active"] is True and hit["provisional"] is False
    assert isinstance(hit["security_id"], int)


def test_name_substring_is_case_insensitive_and_covers_issuer_names(client, market_engine):
    load(
        market_engine,
        TickerRecord("GOOGL", "Alphabet A", "CS", "stocks", "FA", cik="0001652044"),
        TickerRecord("GOOG", "Alphabet C", "CS", "stocks", "FC", cik="0001652044"),
    )
    assert {h["ticker"] for h in search(client, "ALPHABET")} == {"GOOGL", "GOOG"}
    assert search(client, "zzz") == []


def test_ranking_exact_then_current_prefix_then_historical_then_name(client, market_engine):
    load(
        market_engine,
        TickerRecord("OLDCO", "Zeta Foo", "CS", "stocks", "F5"),  # name contains "f"
        TickerRecord("FA", "Fa Corp", "CS", "stocks", "F2"),  # current-Ticker prefix
        TickerRecord("F", "Ford Motor", "CS", "stocks", "F1"),  # exact
        TickerRecord("FB", "Facebook", "CS", "stocks", "FM", active=False, delisted_date=date(2022, 10, 27)),
        TickerRecord("META", "Meta", "CS", "stocks", "FM"),
    )
    got = [(h["ticker"], h["matched_ticker"]) for h in search(client, "F")]
    assert got[0] == ("F", None)
    assert got.index(("META", "FB")) > got.index(("FA", None))  # historical after current prefix
    assert got.index(("OLDCO", None)) > got.index(("META", "FB"))  # name matches last


def test_historical_ticker_shows_the_current_one(client, market_engine):
    load(
        market_engine,
        TickerRecord("FB", "Facebook", "CS", "stocks", "FM", active=False, delisted_date=date(2022, 10, 27)),
        TickerRecord("META", "Meta", "CS", "stocks", "FM"),
    )
    [hit] = search(client, "FB")
    assert hit["ticker"] == "META" and hit["matched_ticker"] == "FB" and hit["active"] is True


def test_reused_ticker_lists_every_security_newest_first_and_flags_inactive(client, market_engine):
    load(
        market_engine,
        TickerRecord("GM", "Old GM", "CS", "stocks", "OLD", active=False, delisted_date=date(2009, 6, 1)),
        TickerRecord("GM", "General Motors", "CS", "stocks", "NEW", list_date=date(2010, 11, 18)),
    )
    hits = search(client, "GM")
    assert [(h["name"], h["active"]) for h in hits] == [("General Motors", True), ("Old GM", False)]


def test_provisional_securities_are_included_and_flagged(client, market_engine):
    load(market_engine, TickerRecord("REAL", "Real Co", "CS", "stocks", "FR"))
    with market_engine.begin() as conn:
        sid = conn.execute(text("INSERT INTO securities (verified) VALUES (false) RETURNING security_id")).scalar_one()
        conn.execute(text("INSERT INTO ticker_periods (ticker, security_id, valid_from) VALUES ('NEWT', :s, '2026-11-01')"), {"s": sid})
    [hit] = search(client, "NEW")
    assert hit["security_id"] == sid and hit["provisional"] is True


def test_results_are_capped(client, market_engine):
    load(market_engine, *[TickerRecord(f"T{i:02d}", f"Co {i}", "CS", "stocks", f"F{i}") for i in range(25)])
    assert len(search(client, "T")) == 10


def test_wildcard_characters_in_the_query_are_literal(client, market_engine):
    load(market_engine, TickerRecord("ABC", "Abc Co", "CS", "stocks", "F1"))
    assert search(client, "%") == [] and search(client, "_") == []


def test_blank_query_returns_nothing(client, market_engine):
    load(market_engine, TickerRecord("ABC", "Abc Co", "CS", "stocks", "F1"))
    assert search(client, "  ") == []
