"""The Watchlist Rule through `market nightly`: Securities within the top N by Liquidity Rank join the Watchlist (ADR-0007)."""

from datetime import date, datetime, timedelta, timezone

import pytest
from sqlalchemy import text

from hundred_acre.market.cli import main
from hundred_acre.market.lake import read_intraday_bars
from hundred_acre.market.source import BarData, FakeMarketDataSource, TickerRecord
from market_helpers import backfill_daily_bars

AS_OF = date(2026, 11, 13)  # a Friday; the 20 trading days ending here start on 2026-10-16
CLOCK = datetime(2026, 11, 14, 12, tzinfo=timezone.utc).timestamp()


def weekdays(end: date, count: int) -> list[date]:
    days, d = [], end
    while len(days) < count:
        if d.weekday() < 5:
            days.append(d)
        d -= timedelta(days=1)
    return sorted(days)


def bar(ticker: str, dollars: float) -> BarData:
    return BarData(ticker, 1.0, 1.0, 1.0, 1.0, dollars, 1.0, 1)  # vwap 1, so dollar volume == volume


def world(dollars: dict[str, float], *, types: dict[str, str] | None = None, days: int = 20) -> FakeMarketDataSource:
    """Securities with a constant dollar volume each trading day, `days` days of Daily Bars ending at AS_OF."""
    s = FakeMarketDataSource()
    types = types or {}
    s.tickers_ = [TickerRecord(t, t, types.get(t, "CS"), "stocks", f"BBG000{t}") for t in dollars]
    s.aggregate_bars = {t: [(d, bar(t, v)) for d in weekdays(AS_OF, days)] for t, v in dollars.items()}
    for d in weekdays(AS_OF, days):
        s.grouped_daily_bars[d] = [bar(t, v) for t, v in dollars.items()]
    return s


def seed_history(s, engine, lake) -> None:
    """Daily Bars before AS_OF (nightly itself loads AS_OF and the day before)."""
    backfill_daily_bars(s, AS_OF - timedelta(days=1), engine=engine, lake=lake, today=AS_OF)


def nightly(s, engine, lake, monkeypatch, n: int = 2, as_of: date = AS_OF) -> int:
    monkeypatch.setenv("MARKET_WATCHLIST_TOP_N", str(n))
    return main(["nightly", "--as-of", as_of.isoformat()], source=s, engine=engine, lake=lake, clock=lambda: CLOCK)


def on_watchlist(engine) -> dict[str, tuple]:
    """ticker -> (added_by, qualified_on, liquidity_rank, avg_dollar_volume)"""
    with engine.connect() as conn:
        rows = conn.execute(text(
            "SELECT p.ticker, w.added_by, w.qualified_on, w.liquidity_rank, w.avg_dollar_volume FROM watchlist w "
            "JOIN ticker_periods p USING (security_id)"
        )).all()
    return {t: tuple(r) for t, *r in rows}


def test_nightly_adds_the_top_n_securities_with_rule_provenance(market_engine, lake, monkeypatch, capsys):
    s = world({"AAA": 300.0, "BBB": 200.0, "CCC": 100.0})
    seed_history(s, market_engine, lake)

    assert nightly(s, market_engine, lake, monkeypatch) == 0

    assert on_watchlist(market_engine) == {"AAA": ("rule", AS_OF, 1, 300.0), "BBB": ("rule", AS_OF, 2, 200.0)}
    assert "watchlist rule added 2 securities" in capsys.readouterr().out


def test_newcomers_latest_intraday_day_is_fetched_but_not_their_history(market_engine, lake, monkeypatch):
    s = world({"AAA": 300.0, "BBB": 200.0, "CCC": 100.0})
    s.intraday_bars["AAA"] = [(datetime(2026, 11, 13, 14, 30, tzinfo=timezone.utc), BarData("AAA", 1, 1, 1, 1, 5.0, 1, 1))]
    seed_history(s, market_engine, lake)

    nightly(s, market_engine, lake, monkeypatch)

    with market_engine.connect() as conn:
        aaa = conn.execute(text("SELECT security_id FROM ticker_periods WHERE ticker = 'AAA'")).scalar_one()
    assert read_intraday_bars(lake, [aaa], AS_OF, AS_OF).height == 1
    assert {t for t, _, _ in s.intraday_calls} == {"AAA", "BBB"}
    assert min(start for _, start, _ in s.intraday_calls) >= AS_OF - timedelta(days=7) - timedelta(days=4)  # no history backfill


def test_a_security_with_fewer_than_20_days_of_bars_has_no_rank(market_engine, lake, monkeypatch):
    s = world({"AAA": 300.0, "BBB": 200.0})
    s.aggregate_bars["NEW"] = [(d, bar("NEW", 9e9)) for d in weekdays(AS_OF, 19)]  # biggest by far, but 19 days
    s.tickers_.append(TickerRecord("NEW", "NEW", "CS", "stocks", "BBG000NEW"))
    for d in weekdays(AS_OF, 19):
        s.grouped_daily_bars[d].append(bar("NEW", 9e9))
    seed_history(s, market_engine, lake)

    nightly(s, market_engine, lake, monkeypatch)

    assert set(on_watchlist(market_engine)) == {"AAA", "BBB"}


def test_securities_tied_at_rank_n_all_qualify(market_engine, lake, monkeypatch):
    s = world({"AAA": 300.0, "BBB": 200.0, "CCC": 200.0, "DDD": 100.0})
    seed_history(s, market_engine, lake)

    nightly(s, market_engine, lake, monkeypatch, n=2)

    assert {t: v[2] for t, v in on_watchlist(market_engine).items()} == {"AAA": 1, "BBB": 2, "CCC": 2}


def test_warrants_units_and_rights_are_not_ranked_and_take_no_slot(market_engine, lake, monkeypatch):
    s = world(
        {"WWW": 900.0, "UUU": 800.0, "RRR": 700.0, "AAA": 300.0, "BBB": 200.0, "CCC": 100.0},
        types={"WWW": "WARRANT", "UUU": "UNIT", "RRR": "RIGHT"},
    )
    seed_history(s, market_engine, lake)

    nightly(s, market_engine, lake, monkeypatch, n=2)

    assert {t: v[2] for t, v in on_watchlist(market_engine).items()} == {"AAA": 1, "BBB": 2}


def test_other_types_and_an_unknown_type_compete(market_engine, lake, monkeypatch):
    s = world({"ETF": 300.0, "ADR": 200.0, "UNK": 100.0}, types={"ETF": "ETF", "ADR": "ADRC"})
    s.tickers_[2] = TickerRecord("UNK", "UNK", None, "stocks", "BBG000UNK")
    seed_history(s, market_engine, lake)

    nightly(s, market_engine, lake, monkeypatch, n=3)

    assert set(on_watchlist(market_engine)) == {"ETF", "ADR", "UNK"}


def test_a_rule_added_security_stays_when_its_rank_falls_away(market_engine, lake, monkeypatch):
    s = world({"AAA": 300.0, "BBB": 200.0, "CCC": 100.0})
    seed_history(s, market_engine, lake)
    nightly(s, market_engine, lake, monkeypatch)

    nxt = date(2026, 11, 16)
    seed = AS_OF
    s.grouped_daily_bars[nxt] = [bar("AAA", 1.0), bar("BBB", 1.0), bar("CCC", 1e12)]  # CCC overtakes by a wide margin
    s.grouped_daily_bars[date(2026, 11, 17)] = list(s.grouped_daily_bars[nxt])
    nightly(s, market_engine, lake, monkeypatch, n=1, as_of=nxt)
    nightly(s, market_engine, lake, monkeypatch, n=1, as_of=date(2026, 11, 17))

    assert set(on_watchlist(market_engine)) == {"AAA", "BBB", "CCC"}
    assert on_watchlist(market_engine)["AAA"][1] == seed  # first provenance kept


def test_a_hand_added_security_keeps_its_first_provenance(market_engine, lake, monkeypatch):
    from hundred_acre.market.watchlist import add_to_watchlist

    s = world({"AAA": 300.0, "BBB": 200.0})
    add_to_watchlist(s, market_engine, lake, "AAA", as_of=AS_OF - timedelta(days=1), today=AS_OF)
    seed_history(s, market_engine, lake)

    nightly(s, market_engine, lake, monkeypatch)

    assert on_watchlist(market_engine)["AAA"] == ("hand", None, None, None)
    assert on_watchlist(market_engine)["BBB"][0] == "rule"


def test_n_defaults_to_1000(market_engine, lake, monkeypatch):
    s = world({"AAA": 300.0, "BBB": 200.0, "CCC": 100.0})
    seed_history(s, market_engine, lake)
    monkeypatch.delenv("MARKET_WATCHLIST_TOP_N", raising=False)

    assert main(["nightly", "--as-of", AS_OF.isoformat()], source=s, engine=market_engine, lake=lake, clock=lambda: CLOCK) == 0

    assert set(on_watchlist(market_engine)) == {"AAA", "BBB", "CCC"}


@pytest.mark.parametrize("value", ["0", "-3", "ten", "2.5"])
def test_an_invalid_n_fails_with_a_clear_message(market_engine, lake, monkeypatch, capsys, value):
    s = world({"AAA": 300.0})
    seed_history(s, market_engine, lake)

    assert nightly(s, market_engine, lake, monkeypatch, n=value) == 1

    assert "MARKET_WATCHLIST_TOP_N must be a whole number, at least 1" in capsys.readouterr().err
    assert on_watchlist(market_engine) == {}


def test_the_rule_makes_no_source_calls(market_engine, lake, monkeypatch):
    s = world({"AAA": 300.0, "BBB": 200.0})
    seed_history(s, market_engine, lake)
    s.aggregate_calls.clear()

    nightly(s, market_engine, lake, monkeypatch)

    assert s.aggregate_calls == []  # Daily Bars come from the lake; nightly's own loads use grouped-daily
