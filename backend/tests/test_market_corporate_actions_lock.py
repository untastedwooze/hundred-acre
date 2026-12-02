"""`market corporate-actions` and `nightly` never write Corporate Actions at the same time (shared advisory lock)."""

import threading
import time
from datetime import date, datetime, timezone

from sqlalchemy import text

from hundred_acre.market.adjustments import corporate_action_history
from hundred_acre.market.cli import main
from hundred_acre.market.lake import read_bars
from hundred_acre.market.source import BarData, Dividend, FakeMarketDataSource, Split, TickerRecord
from market_helpers import load_daily_bars

D1, D2, D3 = date(2026, 11, 2), date(2026, 11, 3), date(2026, 11, 4)
NIGHT = date(2026, 11, 6)
NOW = datetime(2026, 12, 2, 12, 0, tzinfo=timezone.utc).timestamp()


def nvda(engine, lake):
    source = FakeMarketDataSource()
    source.tickers_ = [TickerRecord("NVDA", "Nvidia", "CS", "stocks", "BBG000BBJQV0")]
    for d, c in {D1: 600.0, D2: 150.0, D3: 152.0, NIGHT: 154.0}.items():
        source.grouped_daily_bars[d] = [BarData("NVDA", c, c, c, c, 1000.0, c, 10)]
    for d in (D1, D2, D3):
        sid = load_daily_bars(source, d, engine=engine, lake=lake).security_ids["NVDA"]
    source.split_list = [Split("NVDA", D2, 1, 4, id="s1")]
    source.dividend_list = [Dividend("NVDA", D3, 1.52, id="d1")]
    return source, sid


def lock_key() -> int:
    from hundred_acre.market.adjustments import CORPORATE_ACTIONS_LOCK_KEY

    return CORPORATE_ACTIONS_LOCK_KEY


def hold(engine):
    conn = engine.connect()
    assert conn.execute(text("SELECT pg_try_advisory_lock(:k)"), {"k": lock_key()}).scalar_one()
    return conn


def release(conn):
    conn.execute(text("SELECT pg_advisory_unlock(:k)"), {"k": lock_key()})
    conn.close()


def free(engine) -> bool:
    with engine.connect() as conn:
        got = conn.execute(text("SELECT pg_try_advisory_lock(:k)"), {"k": lock_key()}).scalar_one()
        if got:
            conn.execute(text("SELECT pg_advisory_unlock(:k)"), {"k": lock_key()})
        return got


def command(source, engine, lake):
    return main(["corporate-actions", "--since", "2026-11-01"], source=source, engine=engine, lake=lake, clock=lambda: NOW)


def failing_splits(since):
    raise ValueError("boom")


def test_command_exits_zero_with_message_and_records_nothing_while_lock_held(market_engine, lake, capsys):
    source, sid = nvda(market_engine, lake)
    holder = hold(market_engine)
    try:
        capsys.readouterr()
        code = command(source, market_engine, lake)
    finally:
        release(holder)
    assert code == 0
    assert "already in progress" in capsys.readouterr().out
    assert corporate_action_history(market_engine, sid) == []


def test_command_releases_the_lock_after_running(market_engine, lake):
    source, _ = nvda(market_engine, lake)
    command(source, market_engine, lake)
    assert free(market_engine)


def test_command_releases_the_lock_when_it_fails(market_engine, lake):
    source, _ = nvda(market_engine, lake)
    source.splits = failing_splits
    command(source, market_engine, lake)
    assert free(market_engine)


def test_nightly_loads_bars_then_waits_for_the_holder_and_finishes(market_engine, lake):
    source, sid = nvda(market_engine, lake)
    holder = hold(market_engine)
    result = {}

    def run_nightly():
        result["code"] = main(["nightly", "--as-of", str(NIGHT)], source=source, engine=market_engine, lake=lake, clock=lambda: NOW)

    t = threading.Thread(target=run_nightly)
    t.start()
    try:
        night_bars = lambda: read_bars(lake, [sid], NIGHT, NIGHT, columns=["close"]).height  # noqa: E731
        deadline = time.time() + 20
        while time.time() < deadline and night_bars() == 0:
            time.sleep(0.1)
        assert night_bars() == 1  # Daily Bars loaded on time
        time.sleep(0.5)
        assert t.is_alive()  # now waiting on the lock
        assert corporate_action_history(market_engine, sid) == []
    finally:
        release(holder)
    t.join(30)
    assert not t.is_alive() and result["code"] == 0
    assert len(corporate_action_history(market_engine, sid)) == 2
    assert free(market_engine)


def test_nightly_releases_the_lock_when_its_step_fails(market_engine, lake):
    source, _ = nvda(market_engine, lake)
    source.splits = failing_splits
    main(["nightly", "--as-of", str(NIGHT)], source=source, engine=market_engine, lake=lake, clock=lambda: NOW)
    assert free(market_engine)
