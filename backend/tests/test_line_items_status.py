import pytest
from sqlalchemy import text

from hundred_acre.market.fundamentals import Quarter, import_fundamentals
from hundred_acre.market.fundamentals.line_items import LineItemError, build_line_items
from hundred_acre.market.fundamentals.line_items.status import IDENTITY_TOLERANCE, line_item_status
from hundred_acre.market.cli import main
from test_line_items import filing, load, value

RULES = """\
line_items:
  total_assets:
    tags: [Assets]
  total_liabilities:
    tags: [Liabilities]
  stockholders_equity:
    tags: [StockholdersEquity]
"""
Q4, Q1 = Quarter(2026, 4), Quarter(2027, 1)


@pytest.fixture
def rules(tmp_path):
    directory = tmp_path / "rules"
    directory.mkdir()
    (directory / "v1.yaml").write_text(RULES)
    return directory


@pytest.fixture
def universe(market_engine):
    def add(*ciks):
        with market_engine.begin() as conn:
            for cik in ciks:
                conn.execute(text("INSERT INTO issuers (cik, name) VALUES (:c, 'x')"), {"c": cik})
    return add


def balance(adsh, assets, liabilities, equity, nci=None):
    rows = [value(adsh, assets, tag="Assets"), value(adsh, liabilities, tag="Liabilities"),
            value(adsh, equity, tag="StockholdersEquity")]
    return rows + ([value(adsh, nci, tag="MinorityInterest")] if nci else [])


def coverage(status):
    return {(c.line_item, c.fiscal_year): (c.filings, c.with_value) for c in status.coverage}


def test_coverage_counts_only_10k_filings_by_universe_issuers_per_line_item_and_fiscal_year(lake, market_engine, rules, universe):
    universe("0000320193", "0000000002")
    load(lake, [
        filing("A-1", "2026-11-23 10:00:00"),                              # in Universe, 10-K, has everything
        filing("A-2", "2026-11-23 10:00:00", cik="2"),                     # in Universe, 10-K, assets only
        filing("A-3", "2026-11-23 10:00:00", cik="3"),                     # not in Universe
        filing("A-4", "2026-11-23 10:00:00", cik="320193", form="10-Q"),   # not a 10-K
    ], balance("A-1", "100", "60", "40") + [value("A-2", "5")] + balance("A-3", "1", "1", "1") + balance("A-4", "1", "1", "1"))
    build_line_items(lake, rules)

    status = line_item_status(lake, market_engine, "v1")

    assert coverage(status) == {("total_assets", 2025): (2, 2), ("total_liabilities", 2025): (2, 1),
                                ("stockholders_equity", 2025): (2, 1)}
    assert {c.line_item: c.share for c in status.coverage if c.fiscal_year == 2025}["total_liabilities"] == 0.5


def test_identity_breaks_list_the_three_values_and_balanced_filings_including_noncontrolling_interest_are_not(
        lake, market_engine, rules, universe):
    universe("0000320193", "0000000002", "0000000003")
    load(lake, [filing("A-1", "2026-11-23 10:00:00"), filing("A-2", "2026-11-23 10:00:00", cik="2"),
                filing("A-3", "2026-11-23 10:00:00", cik="3")],
         balance("A-1", "100", "60", "30") + balance("A-2", "100", "60", "30", nci="10") + balance("A-3", "100", "60", "40"))
    build_line_items(lake, rules)

    status = line_item_status(lake, market_engine, "v1")

    assert status.identity_tolerance == IDENTITY_TOLERANCE
    assert [(b.adsh, float(b.total_assets), float(b.total_liabilities), float(b.stockholders_equity)) for b in status.identity_breaks] == [
        ("A-1", 100.0, 60.0, 30.0)]


def test_rule_versions_show_build_record_and_behind_when_not_extended_to_the_latest_imported_quarter(
        lake, market_engine, rules, universe):
    source = load(lake, [filing("A-1", "2026-11-23 10:00:00")], balance("A-1", "100", "60", "40"))
    build_line_items(lake, rules)  # v1 built through Q4
    (rules / "v2.yaml").write_text(RULES)
    source.add_quarter(Q1, filings=[filing("B-1", "2027-02-23 10:00:00")], values=balance("B-1", "1", "1", "0"))
    import_fundamentals(lake, source)
    build_line_items(lake, rules)  # v1 extended and v2 built through Q1
    source.add_quarter(Quarter(2027, 2), filings=[filing("C-1", "2027-05-23 10:00:00")], values=balance("C-1", "1", "1", "0"))
    import_fundamentals(lake, source)
    (rules / "v2.yaml").rename(rules.parent / "v2.yaml.off")
    build_line_items(lake, rules)  # only v1 extended to Q2; v2 stays at Q1

    status = line_item_status(lake, market_engine, "v1")

    records = {r.name: r for r in status.rule_versions}
    assert set(records) == {"v1", "v2"}
    assert (records["v1"].last_quarter, records["v1"].behind) == (Quarter(2027, 2), False)
    assert (records["v2"].last_quarter, records["v2"].behind) == (Quarter(2027, 1), True)
    assert records["v2"].first_built_at <= records["v2"].last_built_at


def test_unbuilt_rule_version_is_an_error(lake, market_engine):
    with pytest.raises(LineItemError, match="v9"):
        line_item_status(lake, market_engine, "v9")


def test_cli_prints_report_and_exits_nonzero_for_unbuilt_version(lake, market_engine, rules, universe, capsys):
    universe("0000320193")
    load(lake, [filing("A-1", "2026-11-23 10:00:00")], balance("A-1", "100", "60", "30"))
    build_line_items(lake, rules)

    assert main(["fundamentals", "line-items", "status", "--rule-version", "v1"], engine=market_engine, lake=lake) == 0
    out = capsys.readouterr().out
    assert "v1" in out and "total_assets" in out and "2025" in out and "A-1" in out and str(IDENTITY_TOLERANCE) in out

    assert main(["fundamentals", "line-items", "status", "--rule-version", "nope"], engine=market_engine, lake=lake) == 1
    assert "nope" in capsys.readouterr().err


def test_equity_tag_that_already_includes_noncontrolling_interest_is_not_double_counted(lake, market_engine, tmp_path, universe):
    directory = tmp_path / "incl"
    directory.mkdir()
    (directory / "v1.yaml").write_text(RULES.replace("[StockholdersEquity]", "[StockholdersEquityIncludingPortionAttributableToNoncontrollingInterest]"))
    universe("0000320193")
    load(lake, [filing("A-1", "2026-11-23 10:00:00")],
         [value("A-1", "100", tag="Assets"), value("A-1", "60", tag="Liabilities"),
          value("A-1", "40", tag="StockholdersEquityIncludingPortionAttributableToNoncontrollingInterest"),
          value("A-1", "10", tag="MinorityInterest")])
    build_line_items(lake, directory)

    assert line_item_status(lake, market_engine, "v1").identity_breaks == []


def test_identity_check_covers_only_the_filing_whose_values_win_at_read_time(lake, market_engine, rules, universe):
    universe("0000320193")
    load(lake, [filing("A-1", "2026-11-23 10:00:00"), filing("A-2", "2026-11-24 10:00:00")],
         balance("A-1", "100", "60", "30") + balance("A-2", "100", "60", "40"))
    build_line_items(lake, rules)

    assert line_item_status(lake, market_engine, "v1").identity_breaks == []


def test_shares_outstanding_dated_after_period_end_counts_as_covered(lake, market_engine, tmp_path, universe):
    directory = tmp_path / "shares"
    directory.mkdir()
    (directory / "v1.yaml").write_text("line_items:\n  shares_outstanding:\n    builtin: shares_outstanding\n")
    universe("0000320193")
    load(lake, [filing("A-1", "2026-11-23 10:00:00")],
         [value("A-1", "5", tag="CommonStockSharesOutstanding", uom="shares", ddate="20260131")])
    build_line_items(lake, directory)

    assert coverage(line_item_status(lake, market_engine, "v1")) == {("shares_outstanding", 2025): (1, 1)}
