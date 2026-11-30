"""The Watchlist Rule through `market nightly`: Securities within the top N by Liquidity Rank join the Watchlist (ADR-0007)."""

from datetime import date, datetime, timedelta, timezone

import pytest
from sqlalchemy import text

from hundred_acre.market.cli import main
from hundred_acre.market.lake import read_bars, read_intraday_bars
from hundred_acre.market.source import BarData, FakeMarketDataSource, TickerRecord
from market_helpers import backfill_daily_bars, load_daily_bars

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


# --- the historical pass (ADR-0007) ---

HISTORY_DAYS = 40


def set_dollars(s, ticker: str, dollars_on) -> None:
    """Replace `ticker`'s dollar volume on every day it has Daily Bars with `dollars_on(day)`."""
    s.aggregate_bars[ticker] = [(d, bar(ticker, dollars_on(d))) for d, _ in s.aggregate_bars[ticker]]
    for d, bars in s.grouped_daily_bars.items():
        s.grouped_daily_bars[d] = [bar(ticker, dollars_on(d)) if b.ticker == ticker else b for b in bars]


def long_world(dollars: dict[str, float], fading: str, *, high_days: int = 20) -> tuple[FakeMarketDataSource, list[date]]:
    """HISTORY_DAYS of Daily Bars; `fading` is huge on its first `high_days` days and negligible afterwards."""
    s = world(dollars, days=HISTORY_DAYS)
    days = weekdays(AS_OF, HISTORY_DAYS)
    set_dollars(s, fading, lambda d: 1000.0 if d in days[:high_days] else 1.0)
    return s, days


def test_the_first_run_adds_a_security_that_ranked_in_the_top_n_only_on_a_past_day(market_engine, lake, monkeypatch):
    s, days = long_world({"AAA": 300.0, "BBB": 200.0, "CCC": 100.0}, "CCC")
    seed_history(s, market_engine, lake)

    nightly(s, market_engine, lake, monkeypatch, n=1)

    wl = on_watchlist(market_engine)
    assert wl["CCC"] == ("rule", days[19], 1, 1000.0)  # first day with a full 20-day window
    assert wl["AAA"][0:2] == ("rule", days[19 + 15])  # CCC's 20-day average falls below 300 once 14 high days are left
    assert "BBB" not in wl


def test_a_delisted_security_that_qualified_in_the_past_is_added(market_engine, lake, monkeypatch):
    s, days = long_world({"AAA": 300.0, "GONE": 100.0}, "GONE")
    s.tickers_[1] = TickerRecord("GONE", "GONE", "CS", "stocks", "BBG000GONE", active=False, delisted_date=days[25])
    s.aggregate_bars["GONE"] = [(d, b) for d, b in s.aggregate_bars["GONE"] if d <= days[25]]
    for d in days[26:]:
        s.grouped_daily_bars[d] = [b for b in s.grouped_daily_bars[d] if b.ticker != "GONE"]
    seed_history(s, market_engine, lake)

    nightly(s, market_engine, lake, monkeypatch, n=1)

    assert on_watchlist(market_engine)["GONE"] == ("rule", days[19], 1, 1000.0)


class RankedRanges:
    """Records the day ranges the rule reads Daily Bars for."""

    def __init__(self, monkeypatch):
        from hundred_acre.market import watchlist_rule

        real = watchlist_rule.read_bars
        self.calls: list[tuple[date, date]] = []

        def spy(lake, ids, start, end, **kw):
            self.calls.append((start, end))
            return real(lake, ids, start, end, **kw)

        monkeypatch.setattr(watchlist_rule, "read_bars", spy)

    def last_end(self) -> date:
        return self.calls[-1][1]

    def reads_before(self, day: date) -> bool:
        return any(start < day for start, _ in self.calls)


def test_a_second_run_ranks_only_the_days_not_yet_evaluated(market_engine, lake, monkeypatch):
    s, days = long_world({"AAA": 300.0, "BBB": 200.0, "CCC": 100.0}, "CCC")
    seed_history(s, market_engine, lake)
    nightly(s, market_engine, lake, monkeypatch, n=1)
    spy = RankedRanges(monkeypatch)
    nxt = date(2026, 11, 16)
    s.grouped_daily_bars[nxt] = list(s.grouped_daily_bars[AS_OF])

    nightly(s, market_engine, lake, monkeypatch, n=1, as_of=nxt)

    assert spy.calls and spy.last_end() == nxt
    assert not spy.reads_before(nxt - timedelta(days=40))  # just the 20-day window ahead of the new day


def test_after_a_missed_night_the_next_run_ranks_the_missed_day_and_as_of(market_engine, lake, monkeypatch):
    s, days = long_world({"AAA": 300.0, "BBB": 200.0, "EEE": 1.0}, "EEE", high_days=0)
    seed_history(s, market_engine, lake)
    nightly(s, market_engine, lake, monkeypatch, n=1)
    missed, as_of = date(2026, 11, 16), date(2026, 11, 17)
    s.grouped_daily_bars[missed] = [bar("AAA", 300.0), bar("BBB", 200.0), bar("EEE", 1e9)]  # EEE leaps ahead on the missed night
    s.grouped_daily_bars[as_of] = list(s.grouped_daily_bars[missed])
    load_daily_bars(s, missed, engine=market_engine, lake=lake)  # the missed night's Daily Bars arrive some other way

    nightly(s, market_engine, lake, monkeypatch, n=1, as_of=as_of)

    assert on_watchlist(market_engine)["EEE"][1] == missed  # the missed day was ranked, not just as_of


def test_raising_n_runs_one_more_full_lookback_and_adds_those_that_ranked_between(market_engine, lake, monkeypatch):
    s, days = long_world({"AAA": 300.0, "BBB": 200.0, "CCC": 100.0}, "CCC")
    seed_history(s, market_engine, lake)
    nightly(s, market_engine, lake, monkeypatch, n=1)
    assert "BBB" not in on_watchlist(market_engine)
    spy = RankedRanges(monkeypatch)

    nightly(s, market_engine, lake, monkeypatch, n=2)  # the same as_of: only the raised N makes the rule look back

    assert on_watchlist(market_engine)["BBB"] == ("rule", days[36], 2, 200.0)  # CCC's average dips below BBB's on day 36
    assert spy.reads_before(days[10])
    spy.calls.clear()
    nightly(s, market_engine, lake, monkeypatch, n=2)
    assert not spy.reads_before(days[10])  # exactly one more full lookback


def test_lowering_n_removes_no_one_and_does_not_look_back(market_engine, lake, monkeypatch):
    s, days = long_world({"AAA": 300.0, "BBB": 200.0, "CCC": 100.0}, "CCC")
    seed_history(s, market_engine, lake)
    nightly(s, market_engine, lake, monkeypatch, n=2)
    before = set(on_watchlist(market_engine))
    spy = RankedRanges(monkeypatch)

    nightly(s, market_engine, lake, monkeypatch, n=1)

    assert set(on_watchlist(market_engine)) == before
    assert not spy.reads_before(days[10])


def test_lowering_n_for_a_night_then_restoring_it_does_not_look_back_again(market_engine, lake, monkeypatch):
    s, days = long_world({"AAA": 300.0, "BBB": 200.0, "CCC": 100.0}, "CCC")
    seed_history(s, market_engine, lake)
    nightly(s, market_engine, lake, monkeypatch, n=2)
    night1, night2 = date(2026, 11, 16), date(2026, 11, 17)
    for d in (night1, night2):
        s.grouped_daily_bars[d] = list(s.grouped_daily_bars[AS_OF])
    nightly(s, market_engine, lake, monkeypatch, n=1, as_of=night1)
    spy = RankedRanges(monkeypatch)

    nightly(s, market_engine, lake, monkeypatch, n=2, as_of=night2)

    assert spy.calls and not spy.reads_before(night1 - timedelta(days=40))


def test_an_invalid_n_fails_before_any_daily_bars_load(market_engine, lake, monkeypatch, capsys):
    s = world({"AAA": 300.0})
    seed_history(s, market_engine, lake)
    with market_engine.connect() as conn:
        ids = list(conn.execute(text("SELECT security_id FROM securities")).scalars())
    assert not read_bars(lake, ids, AS_OF, AS_OF).height

    assert nightly(s, market_engine, lake, monkeypatch, n="0") == 1

    assert "MARKET_WATCHLIST_TOP_N must be a whole number" in capsys.readouterr().err
    assert not read_bars(lake, ids, AS_OF, AS_OF).height
