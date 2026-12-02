"""`market corporate-actions`: backfill Corporate Actions and Adjustment Factors through the CLI entry point."""

from datetime import date, datetime, timezone

import pytest
from sqlalchemy import text

from hundred_acre.market.adjustments import corporate_action_history
from hundred_acre.market.cli import build_parser, main
from hundred_acre.market.lake import read_bars
from hundred_acre.market.priority import PriorityClass as P
from hundred_acre.market.source import BarData, Dividend, FakeMarketDataSource, Split, TickerRecord
import market_helpers
from market_helpers import load_daily_bars

D1, D2, D3, D4, D5 = (date(2026, 11, d) for d in (2, 3, 4, 5, 6))
CLOSES = {D1: 600.0, D2: 150.0, D3: 152.0, D4: 15.2, D5: 15.5}
NOW = datetime(2026, 12, 2, 12, 0, tzinfo=timezone.utc).timestamp()


class SpySource:
    """Records (method, since, Priority Class) per splits/dividends call; `with_priority` derives a sibling."""

    def __init__(self, inner, priority=P.INTERACTIVE, log=None):
        self.inner, self.priority, self.log = inner, priority, log if log is not None else []

    def with_priority(self, priority):
        return SpySource(self.inner, priority, self.log)

    def splits(self, since):
        self.log.append(("splits", since, self.priority))
        return self.inner.splits(since)

    def dividends(self, since):
        self.log.append(("dividends", since, self.priority))
        return self.inner.dividends(since)


def nvda(engine, lake):
    return market_helpers.nvda(engine, lake, CLOSES)


def run(source, engine, lake, *args):
    return main(["corporate-actions", *args], source=source, engine=engine, lake=lake, clock=lambda: NOW)


def closes(lake, sid, basis):
    return read_bars(lake, [sid], D1, D5, columns=["close"], basis=basis)["close"].to_list()


def test_default_since_is_the_history_limit_and_requests_are_backfill(market_engine, lake):
    spy = SpySource(nvda(market_engine, lake)[0])
    assert run(spy, market_engine, lake) == 0
    assert spy.log == [("splits", date(2024, 12, 2), P.BACKFILL), ("dividends", date(2024, 12, 2), P.BACKFILL)]


def test_earlier_since_is_unclamped_and_later_is_honoured(market_engine, lake):
    spy = SpySource(nvda(market_engine, lake)[0])
    run(spy, market_engine, lake, "--since", "2020-01-01")
    run(spy, market_engine, lake, "--since", "2026-06-01")
    assert {s for _, s, _ in spy.log} == {date(2020, 1, 1), date(2026, 6, 1)}


def test_records_actions_rebuilds_factors_and_rerun_records_nothing(market_engine, lake, capsys):
    source, sid = nvda(market_engine, lake)
    assert run(source, market_engine, lake, "--since", "2026-11-01") == 0
    out = capsys.readouterr().out
    assert "recorded 2 corporate actions" in out and "rebuilt adjustment factors for 1 securities" in out
    assert closes(lake, sid, "split")[0] == pytest.approx(600.0 / 4)
    assert closes(lake, sid, "total_return")[0] == pytest.approx(600.0 / 4 * (150.0 - 1.52) / 150.0)

    assert run(source, market_engine, lake, "--since", "2026-11-01") == 0
    out = capsys.readouterr().out
    assert "recorded 0 corporate actions" in out
    assert [a.revision for a in corporate_action_history(market_engine, sid)] == [1, 1]


def test_interrupted_run_is_repaired_by_a_rerun(market_engine, lake):
    source, sid = nvda(market_engine, lake)
    run(source, market_engine, lake, "--since", "2026-11-01")
    with lake.connect() as con:  # simulate a crash before the rebuild: stale factors
        con.execute("DELETE FROM lake.adjustment_factors")
    assert closes(lake, sid, "split")[0] == pytest.approx(600.0)

    run(source, market_engine, lake, "--since", "2026-11-01")

    assert closes(lake, sid, "split")[0] == pytest.approx(600.0 / 4)


def test_late_bar_gets_its_total_return_factor_on_rerun(market_engine, lake):
    source = FakeMarketDataSource()
    source.tickers_ = [TickerRecord("NVDA", "Nvidia", "CS", "stocks", "BBG000BBJQV0")]
    for d in (D3, D4):
        source.grouped_daily_bars[d] = [BarData("NVDA", 100.0, 100.0, 100.0, 100.0, 1.0, 100.0, 1)]
        sid = load_daily_bars(source, d, engine=market_engine, lake=lake).security_ids["NVDA"]
    source.dividend_list = [Dividend("NVDA", D3, 1.0, id="d1")]
    run(source, market_engine, lake, "--since", "2026-11-01")  # no previous-day Bar yet: multiplier 1.0

    source.grouped_daily_bars[D2] = [BarData("NVDA", 50.0, 50.0, 50.0, 50.0, 1.0, 50.0, 1)]
    load_daily_bars(source, D2, engine=market_engine, lake=lake)
    run(source, market_engine, lake, "--since", "2026-11-01")

    total = read_bars(lake, [sid], D2, D2, columns=["close"], basis="total_return")["close"].to_list()
    assert total == pytest.approx([50.0 * (50.0 - 1.0) / 50.0])


def test_unresolved_actions_are_counted_listed_truncated_and_not_stored(market_engine, lake, capsys):
    source, _ = nvda(market_engine, lake)
    source.split_list = [Split(f"ZZ{i:02d}", D2, 1, 2, id=f"z{i}") for i in range(23)]
    source.dividend_list = []
    assert run(source, market_engine, lake, "--since", "2026-11-01") == 0
    out = capsys.readouterr().out
    assert "skipped 23 unresolved corporate actions" in out
    assert "ZZ00" in out and "ZZ19" in out and "ZZ20" not in out
    assert "… and 3 more" in out
    with market_engine.connect() as conn:
        assert conn.execute(text("SELECT count(*) FROM corporate_action_revisions")).scalar() == 0


def test_security_with_several_actions_is_rebuilt_once(market_engine, lake, capsys):
    source, _ = nvda(market_engine, lake)
    run(source, market_engine, lake, "--since", "2026-11-01")
    assert "for 1 securities" in capsys.readouterr().out


def test_help_lists_the_command_with_the_since_default(capsys):
    with pytest.raises(SystemExit):
        build_parser().parse_args(["--help"])
    out = capsys.readouterr().out
    assert "corporate-actions" in out and "History Limit" in out


def test_action_revised_onto_another_security_rebuilds_the_one_it_left(market_engine, lake):
    source, sid = nvda(market_engine, lake)
    source.dividend_list = []  # NVDA's only action is the split
    source.tickers_.append(TickerRecord("AAPL", "Apple", "CS", "stocks", "BBG001S5N8V8"))
    for d in CLOSES:
        source.grouped_daily_bars[d].append(BarData("AAPL", 10.0, 10.0, 10.0, 10.0, 1.0, 10.0, 1))
        load_daily_bars(source, d, engine=market_engine, lake=lake)
    run(source, market_engine, lake, "--since", "2026-11-01")
    assert closes(lake, sid, "split")[0] == pytest.approx(600.0 / 4)

    source.split_list = [Split("AAPL", D2, 1, 4, id="s1")]  # the source reassigns the split to AAPL
    run(source, market_engine, lake, "--since", "2026-11-01")

    assert closes(lake, sid, "split") == list(CLOSES.values())
