"""`market watchlist backfill`: scheduled, single-instance Intraday history fill for the Watchlist (#82)."""

import re
from datetime import date, datetime, timezone
from pathlib import Path

import pytest
from sqlalchemy import text

from hundred_acre.market.cli import build_parser, main
from hundred_acre.market.history_limit import history_limit
from hundred_acre.market.priority import PriorityClass as P
from hundred_acre.market.reference import sync_reference
from hundred_acre.market.source import BarData, FakeMarketDataSource, TickerRecord

from test_market_cli_priority import SpySource

CRONTAB = Path(__file__).resolve().parents[2] / "ops" / "scheduler" / "crontab"
AS_OF = "2026-11-27"


def watched_source(engine) -> SpySource:
    inner = FakeMarketDataSource()
    inner.tickers_ = [TickerRecord("AAPL", "Apple", "CS", "stocks", "BBG001S5N8V8")]
    inner.intraday_bars["AAPL"] = [(datetime(2026, 11, 25, 14, 30, tzinfo=timezone.utc), BarData("AAPL", 1, 1, 1, 1, 5.0, 1, 1))]
    sync_reference(inner, engine)
    with engine.begin() as conn:
        conn.execute(text("INSERT INTO watchlist (security_id) SELECT security_id FROM securities"))
    return SpySource(inner)


def run(s, engine, lake):
    return main(["watchlist", "backfill", "--as-of", AS_OF], source=s, engine=engine, lake=lake)


def test_backfill_fetches_from_the_history_limit_at_backfill_priority(market_engine, lake):
    s = watched_source(market_engine)
    assert run(s, market_engine, lake) == 0
    starts = {start for _, start, _ in s.inner.intraday_calls}
    assert starts == {history_limit(date.today())}
    assert {end for _, _, end in s.inner.intraday_calls} == {date(2026, 11, 27)}
    assert {p for name, p in s.log if name == "intraday_aggregates"} == {P.BACKFILL}


def test_second_run_makes_no_intraday_calls(market_engine, lake):
    s = watched_source(market_engine)
    run(s, market_engine, lake)
    s.inner.intraday_calls.clear()
    assert run(s, market_engine, lake) == 0
    assert s.inner.intraday_calls == []


def test_concurrent_run_exits_zero_at_once_without_calls(market_engine, lake, capsys):
    s = watched_source(market_engine)
    holder = market_engine.connect()
    try:
        assert holder.execute(text("SELECT pg_try_advisory_lock(:k)"), {"k": _guard_key()}).scalar_one()
        capsys.readouterr()
        assert run(s, market_engine, lake) == 0
    finally:
        holder.close()
    assert "already in progress" in capsys.readouterr().out
    assert s.inner.intraday_calls == []


def test_guard_is_released_after_a_run(market_engine, lake):
    s = watched_source(market_engine)
    run(s, market_engine, lake)
    s.inner.intraday_calls.clear()
    with market_engine.connect() as conn:
        assert conn.execute(text("SELECT pg_try_advisory_lock(:k)"), {"k": _guard_key()}).scalar_one()


def _guard_key() -> int:
    from hundred_acre.market.watchlist import BACKFILL_LOCK_KEY

    return BACKFILL_LOCK_KEY


def test_crontab_runs_the_watchlist_backfill_daily_after_nightly():
    lines = [l for l in CRONTAB.read_text().splitlines() if l.strip() and not l.startswith("#")]
    entry = [l for l in lines if "market watchlist backfill --as-of latest" in l]
    assert len(entry) == 1 and entry[0].split()[:5] == ["0", "4", "*", "*", "*"]
    assert "deliberately not scheduled" not in CRONTAB.read_text()


def test_watchlist_help_lists_backfill(capsys):
    with pytest.raises(SystemExit):
        build_parser().parse_args(["watchlist", "--help"])
    assert re.search(r"^\s+backfill\s", capsys.readouterr().out, re.M)
