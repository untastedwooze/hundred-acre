import pytest
from fastapi.testclient import TestClient

from factors_world import load_world, trading_days
from hundred_acre.main import app
from hundred_acre.market.adjustments import sync_corporate_actions
from hundred_acre.market.api import get_lake, get_market_engine
from hundred_acre.market.source import Dividend, Split


@pytest.fixture
def client(market_engine, lake):
    app.dependency_overrides[get_market_engine] = lambda: market_engine
    app.dependency_overrides[get_lake] = lambda: lake
    yield TestClient(app)
    app.dependency_overrides.clear()


@pytest.fixture
def world(market_engine, lake):
    days = trading_days(market_engine)[:10]
    source, ids = load_world(
        market_engine, lake, days,
        {
            "SPL": [100.0] * 5 + [25.0] * 5,
            "GAP": [10.0, 10.0, None] + [10.0] * 7,
            "NONE": [None] * 10,
            "FLAT": [100.0] * 10,
        },
    )
    source.split_list = [Split("SPL", days[5], 1, 4, id="s1")]  # 4-for-1
    source.dividend_list = [Dividend("SPL", days[8], 0.25, id="d1")]
    sync_corporate_actions(source, days[0], engine=market_engine, lake=lake)
    return days, ids


def bars(client, sid, basis=None):
    r = client.get(f"/api/market/securities/{sid}/daily-bars", params={"basis": basis} if basis else {})
    assert r.status_code == 200
    return r.json()


def test_prices_differ_by_basis_across_a_split_and_a_dividend_but_volume_does_not(client, world):
    days, ids = world
    sid = ids["SPL"]
    split, total, raw = (bars(client, sid, b)["bars"] for b in ("split", "total_return", "unadjusted"))

    assert bars(client, sid)["bars"] == split  # default is split
    assert [b["close"] for b in raw] == [100.0] * 5 + [25.0] * 5
    assert [b["close"] for b in split] == pytest.approx([25.0] * 5 + [25.0] * 5)
    assert total[0]["close"] == pytest.approx(25.0 * (1 - 0.25 / 25.0))  # the dividend is reinvested too
    assert total[0]["close"] < split[0]["close"]
    assert set(split[0]) == {"date", "open", "high", "low", "close", "volume", "vwap"}
    assert split[0]["date"] == str(days[0])
    volumes = [[b["volume"] for b in s] for s in (split, total, raw)]
    assert volumes[0] == volumes[1] == volumes[2]
    assert volumes[0][0] == pytest.approx(4000.0)  # split-adjusted even under Unadjusted
    assert volumes[0][9] == 1000.0


def test_missing_trading_days_in_the_span_are_listed_as_gaps(client, world):
    days, ids = world
    body = bars(client, ids["GAP"])
    assert body["gaps"] == [str(days[2])]
    assert len(body["bars"]) == 9
    assert bars(client, ids["FLAT"])["gaps"] == []


def test_no_bars_is_an_empty_list_not_an_error(client, world):
    _, ids = world
    assert bars(client, ids["NONE"]) == {"bars": [], "gaps": []}


def test_unknown_security_and_unknown_basis(client, world):
    _, ids = world
    assert client.get("/api/market/securities/987654/daily-bars").status_code == 404
    assert client.get(f"/api/market/securities/{ids['FLAT']}/daily-bars", params={"basis": "bogus"}).status_code == 422
