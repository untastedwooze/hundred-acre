from datetime import date

import pytest
from fastapi.testclient import TestClient

from factors_world import T1, WINDOW_DAYS, WINDOW_END, factor_matrix, factor_source, load_world, prices_from, trading_days
from hundred_acre.main import app
from hundred_acre.market.api import get_lake, get_market_engine
from hundred_acre.market.factors import import_reference_factor_returns, refresh_factor_exposures

BETAS = [1.1, 0.4, -0.3, 0.2, 0.15, -0.25]


@pytest.fixture
def client(market_engine, lake):
    app.dependency_overrides[get_market_engine] = lambda: market_engine
    app.dependency_overrides[get_lake] = lambda: lake
    yield TestClient(app)
    app.dependency_overrides.clear()


@pytest.fixture
def world(market_engine, lake):
    days = trading_days(market_engine)
    matrix = factor_matrix(len(days))
    load_world(market_engine, lake, days, {"AAA": prices_from(matrix, 0.0003, BETAS), "THIN": [None] * len(days)})
    return days, matrix


def refreshed(market_engine, lake, world):
    days, matrix = world
    import_reference_factor_returns(lake, factor_source(days, matrix), now=T1)
    refresh_factor_exposures(market_engine, lake, window_days=WINDOW_DAYS)


def world_ids(client):
    ids = {t: client.get(f"/api/market/tickers/{t}").json()["security_id"] for t in ("AAA",)}
    return None, ids


def test_resolves_a_ticker_to_its_security_as_of_a_date(client, world):
    body = client.get("/api/market/tickers/AAA", params={"on": "2026-10-01"}).json()
    assert body["ticker"] == "AAA" and isinstance(body["security_id"], int)


def test_the_old_ticker_resolution_route_is_gone(client, world):
    assert client.get("/api/market/securities/AAA").status_code == 422  # now the Security resource: id must be an integer


def test_security_detail_has_identity_and_flags(client, world):
    _, ids = world_ids(client)
    body = client.get(f"/api/market/securities/{ids['AAA']}").json()
    assert body == {
        "security_id": ids["AAA"], "ticker": "AAA", "name": "AAA", "type": "common_stock",
        "issuer": None, "active": True, "provisional": False,
        "ticker_history": [{"ticker": "AAA", "start": body["ticker_history"][0]["start"]}], "delisting": None,
    }


def test_unknown_security_id_is_a_404(client, world):
    assert client.get("/api/market/securities/987654").status_code == 404


def test_unknown_ticker_is_a_clear_404(client, world):
    r = client.get("/api/market/tickers/NOPE")
    assert r.status_code == 404 and "NOPE" in r.json()["detail"]


def test_factor_vintage_and_through_date(client, market_engine, lake, world):
    assert client.get("/api/market/factors/vintage").json()["vintage"] is None
    refreshed(market_engine, lake, world)
    body = client.get("/api/market/factors/vintage").json()
    assert body["vintage"].startswith("2026-11-01-")
    assert body["through_date"] == "2026-10-15"
    assert "Kenneth R. French" in body["attribution"]


def test_exposure_series_filtered_by_model(client, market_engine, lake, world):
    refreshed(market_engine, lake, world)
    ff6 = client.get("/api/market/factors/exposures", params={"ticker": "AAA", "model": "ff6"}).json()
    assert ff6["empty_reason"] is None and ff6["model"] == "ff6"
    last = ff6["series"][-1]
    assert last["window_end"] == str(WINDOW_END)
    assert last["alpha"] == pytest.approx(0.0003) and last["r_squared"] == pytest.approx(1.0)
    assert len(last["betas"]) == 6 and last["betas"][0]["factor"] == "Mkt-RF"
    assert last["betas"][0]["value"] == pytest.approx(1.1)
    assert ff6["vintage"]["through_date"] == "2026-10-15"

    capm = client.get("/api/market/factors/exposures", params={"ticker": "AAA", "model": "capm"}).json()
    assert [b["factor"] for b in capm["series"][-1]["betas"]] == ["Mkt-RF"]


@pytest.mark.parametrize(
    "ticker,reason",
    [("NOPE", "unknown_ticker"), ("THIN", "too_little_history")],
)
def test_empty_responses_say_why(client, market_engine, lake, world, ticker, reason):
    refreshed(market_engine, lake, world)
    body = client.get("/api/market/factors/exposures", params={"ticker": ticker}).json()
    assert body["series"] == [] and body["empty_reason"] == reason and body["message"]


def test_no_factor_returns_yet(client, world):
    body = client.get("/api/market/factors/exposures", params={"ticker": "AAA"}).json()
    assert body["empty_reason"] == "no_factor_returns" and body["vintage"] is None


def test_rejects_an_unknown_model(client, world):
    assert client.get("/api/market/factors/exposures", params={"ticker": "AAA", "model": "x"}).status_code == 422


def test_factor_returns_short_of_a_month_end_is_distinct_from_too_little_history(client, market_engine, lake, world):
    days, matrix = world
    import_reference_factor_returns(lake, factor_source(days, matrix, through=date(2026, 6, 20)), now=T1)
    refresh_factor_exposures(market_engine, lake, window_days=WINDOW_DAYS)

    body = client.get("/api/market/factors/exposures", params={"ticker": "AAA"}).json()
    thin = client.get("/api/market/factors/exposures", params={"ticker": "THIN"}).json()

    assert body["series"] == [] and body["empty_reason"] == "factor_returns_not_at_month_end"
    assert thin["empty_reason"] == "too_little_history"
    assert body["message"] != thin["message"] and "month-end" in body["message"] and "month-end" not in thin["message"]


def _history_world(market_engine, lake):
    from sqlalchemy import text
    from hundred_acre.market.delistings import set_delisting_outcome, sync_delistings
    from market_helpers import load_daily_bars
    from hundred_acre.market.reference import sync_reference
    from hundred_acre.market.source import BarData, FakeMarketDataSource, TickerRecord

    d1, d2 = date(2026, 11, 2), date(2026, 11, 3)
    s = FakeMarketDataSource()
    s.tickers_ = [
        TickerRecord("ATVI", "Activision", "CS", "stocks", "F1", active=False, delisted_date=d2),
        TickerRecord("PXD", "Pioneer", "CS", "stocks", "F2", active=False, delisted_date=d1),
        TickerRecord("XOM", "Exxon", "CS", "stocks", "F3"),
    ]
    def px(t, c):
        return BarData(t, c, c, c, c, 1.0, c, 1)
    s.grouped_daily_bars[d1] = [px("ATVI", 94.0), px("PXD", 250.0), px("XOM", 100.0)]
    s.grouped_daily_bars[d2] = [px("ATVI", 94.5), px("XOM", 101.0)]
    sync_reference(s, market_engine)
    for d in (d1, d2):
        load_daily_bars(s, d, engine=market_engine, lake=lake)
    with market_engine.connect() as c:
        ids = dict(c.execute(text("SELECT ticker, security_id FROM ticker_periods")).all())
    sync_delistings(market_engine, lake)
    return ids, set_delisting_outcome


def test_detail_has_ticker_history_oldest_first_and_no_delisting_when_active(client, market_engine, lake):
    from sqlalchemy import text
    ids, _ = _history_world(market_engine, lake)
    with market_engine.begin() as c:
        c.execute(text("UPDATE ticker_periods SET valid_from = '2020-01-01', valid_to = '2022-06-08' WHERE ticker = 'XOM'"))
        c.execute(text("INSERT INTO ticker_periods (ticker, security_id, valid_from) VALUES ('XOMX', :i, '2022-06-09')"), {"i": ids["XOM"]})
    body = client.get(f"/api/market/securities/{ids['XOM']}").json()
    assert body["ticker"] == "XOMX"
    assert body["ticker_history"] == [{"ticker": "XOM", "start": "2020-01-01"}, {"ticker": "XOMX", "start": "2022-06-09"}]
    assert body["delisting"] is None


def test_detail_shows_assumed_cash_delisting(client, market_engine, lake):
    ids, _ = _history_world(market_engine, lake)
    body = client.get(f"/api/market/securities/{ids['ATVI']}").json()
    assert body["delisting"] == {
        "day": "2026-11-03", "outcome": "cash", "cash_per_share": 94.5, "target_security_id": None,
        "target_ticker": None, "ratio": None, "assumed": True,
    }


def test_detail_shows_confirmed_conversion_with_target_ticker(client, market_engine, lake):
    ids, set_outcome = _history_world(market_engine, lake)
    set_outcome(market_engine, ids["PXD"], convert_to=ids["XOM"], ratio=2.3234)
    d = client.get(f"/api/market/securities/{ids['PXD']}").json()["delisting"]
    assert (d["outcome"], d["target_security_id"], d["target_ticker"], d["ratio"], d["assumed"], d["cash_per_share"]) == (
        "conversion", ids["XOM"], "XOM", 2.3234, False, None)


def test_detail_shows_worthless_delisting(client, market_engine, lake):
    ids, set_outcome = _history_world(market_engine, lake)
    set_outcome(market_engine, ids["PXD"], worthless=True)
    d = client.get(f"/api/market/securities/{ids['PXD']}").json()["delisting"]
    assert (d["outcome"], d["assumed"], d["day"]) == ("worthless", False, "2026-11-02")


def test_detail_of_a_provisional_security_is_flagged(client, market_engine, lake):
    from sqlalchemy import text
    ids, _ = _history_world(market_engine, lake)
    with market_engine.begin() as c:
        c.execute(text("UPDATE securities SET verified = false WHERE security_id = :i"), {"i": ids["XOM"]})
    body = client.get(f"/api/market/securities/{ids['XOM']}").json()
    assert body["provisional"] is True and body["ticker_history"][0]["ticker"] == "XOM"
