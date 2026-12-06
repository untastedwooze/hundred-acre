"""Review fixes for the EDGAR fundamentals import (#40): lock, weekly cap, error wrapping, DST gap, duplicate-row tiebreak."""

import http.client
import threading
import time
from datetime import date, datetime, timezone
from decimal import Decimal

import pytest
from sqlalchemy import text

from hundred_acre.market import jobs
from hundred_acre.market.fundamentals import (
    FakeFundamentalsSource, FundamentalsError, Quarter, SecFundamentalsSource, import_fundamentals, imported_quarters,
    read_filings, read_reported_values,
)
from hundred_acre.market.fundamentals import importer
from hundred_acre.market.fundamentals.importer import FUNDAMENTALS_IMPORT_LOCK_KEY
from hundred_acre.market.source import FakeMarketDataSource
from hundred_acre.market.trading_calendar import generate_calendar
from test_fundamentals_import import Q1, Q2, filing, value

MON = date(2026, 11, 23)


def many_quarters(n):
    source = FakeFundamentalsSource()
    for i in range(n):
        q = Quarter(2024 + i // 4, i % 4 + 1)
        source.add_quarter(q, filings=[filing(f"0000000001-24-{i:06d}")], values=[value(f"0000000001-24-{i:06d}")])
    return source


def hold(engine):
    conn = engine.connect()
    assert conn.execute(text("SELECT pg_try_advisory_lock(:k)"), {"k": FUNDAMENTALS_IMPORT_LOCK_KEY}).scalar_one()
    return conn


def release(conn):
    conn.execute(text("SELECT pg_advisory_unlock(:k)"), {"k": FUNDAMENTALS_IMPORT_LOCK_KEY})
    conn.close()


def test_import_refuses_while_another_import_holds_the_lock(market_engine, lake):
    source = many_quarters(1)
    conn = hold(market_engine)
    try:
        with pytest.raises(FundamentalsError, match="already in progress"):
            import_fundamentals(lake, source, engine=market_engine)
    finally:
        release(conn)
    assert source.downloads == []
    assert len(import_fundamentals(lake, source, engine=market_engine)) == 1


def test_a_waiting_import_rechecks_recorded_quarters_under_the_lock(market_engine, lake):
    source = many_quarters(2)
    conn = hold(market_engine)
    result = {}
    waiter = threading.Thread(target=lambda: result.update(r=import_fundamentals(lake, source, engine=market_engine, blocking=True)))
    waiter.start()
    time.sleep(0.5)
    assert waiter.is_alive()  # waiting on the lock
    importer._import_quarter(lake, source, Quarter(2024, 1))  # the lock holder's work
    importer._import_quarter(lake, source, Quarter(2024, 2))
    release(conn)
    waiter.join(timeout=30)
    assert result["r"] == []
    assert source.downloads == [Quarter(2024, 1), Quarter(2024, 2)]  # nothing downloaded twice
    assert len(imported_quarters(lake)) == 2


def test_max_quarters_bounds_one_run_oldest_first_and_the_rest_waits(lake):
    source = many_quarters(5)
    assert [r.quarter for r in import_fundamentals(lake, source, max_quarters=2)] == [Quarter(2024, 1), Quarter(2024, 2)]
    assert len(import_fundamentals(lake, source)) == 3


def test_weekly_imports_at_most_the_cap_and_the_next_week_continues(market_engine, lake, monkeypatch):
    monkeypatch.setattr(jobs, "WEEKLY_FUNDAMENTALS_MAX_QUARTERS", 2)
    source = many_quarters(5)
    jobs.run_weekly(FakeMarketDataSource(), MON, engine=market_engine, lake=lake, fundamentals_source=source)
    assert len(imported_quarters(lake)) == 2
    jobs.run_weekly(FakeMarketDataSource(), MON, engine=market_engine, lake=lake, fundamentals_source=source)
    assert len(imported_quarters(lake)) == 4


def test_weekly_skips_the_import_while_a_manual_import_runs(market_engine, lake, caplog):
    conn = hold(market_engine)
    try:
        jobs.run_weekly(FakeMarketDataSource(), MON, engine=market_engine, lake=lake, fundamentals_source=many_quarters(1))
    finally:
        release(conn)
    assert "already in progress" in caplog.text and imported_quarters(lake) == []


@pytest.mark.parametrize("error", [http.client.IncompleteRead(b"ab", 10), http.client.RemoteDisconnected("gone")])
def test_http_client_errors_are_fundamentals_errors_for_fetch_and_listing(lake, error):
    def failing_fetch(url, user_agent):
        if url.endswith(".zip"):
            raise error
        return b"financial-statement-data-sets/2024q1.zip"

    with pytest.raises(FundamentalsError, match="2024Q1"):
        import_fundamentals(lake, SecFundamentalsSource(user_agent="a b@c.d", http_get=failing_fetch))

    def failing_list(url, user_agent):
        raise error

    with pytest.raises(FundamentalsError, match="could not list"):
        import_fundamentals(lake, SecFundamentalsSource(user_agent="a b@c.d", http_get=failing_list))


def test_storage_failure_names_the_quarter_and_keeps_earlier_ones(lake, monkeypatch):
    real = importer.commit
    calls = []

    def flaky(con, *statements):
        calls.append(1)
        if len(calls) == 2:
            raise RuntimeError("disk full")
        return real(con, *statements)

    monkeypatch.setattr(importer, "commit", flaky)
    with pytest.raises(FundamentalsError, match="2024Q2.*disk full") as failure:
        import_fundamentals(lake, many_quarters(3))
    assert failure.value.quarter == Quarter(2024, 2)
    assert [r.quarter for r in failure.value.imported] == [Quarter(2024, 1)]
    assert [r.quarter for r in imported_quarters(lake)] == [Quarter(2024, 1)]


def test_acceptance_in_the_spring_forward_gap_is_shifted_forward_instead_of_failing_the_quarter(lake):
    source = FakeFundamentalsSource()
    source.add_quarter(Q1, filings=[filing("A-1", accepted="2024-03-10 02:30:00.0"), filing("A-2", accepted="2024-03-10 03:30:00.0")])
    import_fundamentals(lake, source)
    got = {r["adsh"]: r["accepted_at"] for r in read_filings(lake).to_dicts()}
    assert got["A-1"] == datetime(2024, 3, 10, 7, 30, tzinfo=timezone.utc)  # 03:30 EDT, the same instant as A-2
    assert got["A-2"] == datetime(2024, 3, 10, 7, 30, tzinfo=timezone.utc)


def test_duplicate_rows_in_one_filing_keep_the_first_in_source_order_not_the_largest(lake, market_engine):
    generate_calendar(market_engine, date(2024, 1, 1), date(2024, 12, 31))
    source = FakeFundamentalsSource()
    source.add_quarter(Q2, filings=[filing("A-1")], values=[value("A-1", value="5"), value("A-1", value="100")])
    import_fundamentals(lake, source)
    got = read_reported_values(lake, market_engine, ["320193"], ["Assets"], date(2024, 6, 3))
    assert got["value"].to_list() == [Decimal("5")]
