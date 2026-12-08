from datetime import date
from pathlib import Path

import pytest

from hundred_acre.market import jobs
from hundred_acre.market.cli import main
from hundred_acre.market.fundamentals import FakeFundamentalsSource, Quarter, imported_quarters
from hundred_acre.market.source import FakeMarketDataSource

MON = date(2026, 11, 23)


def _record_order(monkeypatch):
    order = []
    for name in (
        "import_reference_factor_returns", "import_fundamentals", "backfill_intraday_bars", "refresh_statistics",
        "refresh_factor_exposures",
    ):
        real = getattr(jobs, name, None)
        monkeypatch.setattr(jobs, name, lambda *a, _n=name, _r=real, **k: (order.append(_n), _r(*a, **k) if _r else None)[1], raising=False)
    return order


def _source_with_one_quarter():
    source = FakeFundamentalsSource()
    source.add_quarter(Quarter(2024, 1))
    return source


def test_weekly_runs_the_fundamentals_import_right_after_the_factor_import(market_engine, lake, monkeypatch):
    order = _record_order(monkeypatch)
    jobs.run_weekly(FakeMarketDataSource(), MON, engine=market_engine, lake=lake, fundamentals_source=FakeFundamentalsSource())
    assert order[:3] == ["import_reference_factor_returns", "import_fundamentals", "backfill_intraday_bars"]


def test_weekly_imports_from_the_injected_fundamentals_source(market_engine, lake):
    jobs.run_weekly(FakeMarketDataSource(), MON, engine=market_engine, lake=lake, fundamentals_source=_source_with_one_quarter())
    assert [q.quarter for q in imported_quarters(lake)] == [Quarter(2024, 1)]


class Exploding:
    def published_quarters(self):
        raise RuntimeError("boom")

    def fetch(self, quarter):
        raise RuntimeError("boom")


def test_failed_fundamentals_import_is_logged_and_the_rest_still_runs(market_engine, lake, monkeypatch, caplog):
    order = _record_order(monkeypatch)
    jobs.run_weekly(FakeMarketDataSource(), MON, engine=market_engine, lake=lake, fundamentals_source=Exploding())
    assert "Fundamentals import failed" in caplog.text
    assert order[-2:] == ["refresh_statistics", "refresh_factor_exposures"]


def test_missing_sec_user_agent_is_just_a_logged_warning(market_engine, lake, monkeypatch, caplog):
    monkeypatch.delenv("SEC_USER_AGENT", raising=False)
    order = _record_order(monkeypatch)
    jobs.run_weekly(FakeMarketDataSource(), MON, engine=market_engine, lake=lake)
    assert "Fundamentals import failed" in caplog.text and "SEC_USER_AGENT" in caplog.text
    assert order[-1] == "refresh_factor_exposures"


def test_weekly_command_passes_the_injected_fundamentals_source(market_engine, lake):
    code = main(
        ["weekly", "--as-of", "2026-11-23"], source=FakeMarketDataSource(), engine=market_engine, lake=lake,
        fundamentals_source=_source_with_one_quarter(),
    )
    assert code == 0 and len(imported_quarters(lake)) == 1


def test_scheduler_container_receives_sec_user_agent_through_the_shared_backend_environment():
    yaml = pytest.importorskip("yaml")
    compose = yaml.safe_load((Path(__file__).resolve().parents[2] / "compose.yaml").read_text())
    assert "SEC_USER_AGENT" in compose["services"]["scheduler"]["environment"]


def test_failed_fundamentals_import_skips_the_line_item_build(market_engine, lake, monkeypatch):
    built = []
    monkeypatch.setattr(jobs, "build_line_items", lambda *a, **k: built.append(1))
    jobs.run_weekly(FakeMarketDataSource(), MON, engine=market_engine, lake=lake, fundamentals_source=Exploding())
    assert built == []
