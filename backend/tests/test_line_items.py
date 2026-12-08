from datetime import date, datetime, timezone
from decimal import Decimal

import pytest

from hundred_acre.market.fundamentals import FakeFundamentalsSource, Quarter, import_fundamentals
from hundred_acre.market.fundamentals.line_items import LineItemError, build_line_items, read_line_items
from hundred_acre.market.trading_calendar import generate_calendar

Q = Quarter(2026, 4)
RULES_V1 = """\
line_items:
  total_assets:
    tags: [Assets, AssetsNet]
  revenue:
    tags: [RevenueFromContractWithCustomerExcludingAssessedTax, Revenues]
"""


@pytest.fixture(autouse=True)
def calendar(market_engine):
    generate_calendar(market_engine, date(2026, 11, 1), date(2026, 12, 31))


@pytest.fixture
def rules(tmp_path):
    directory = tmp_path / "rules"
    directory.mkdir()
    (directory / "v1.yaml").write_text(RULES_V1)
    return directory


def filing(adsh, accepted, cik="320193", form="10-K", **kw):
    return {"adsh": adsh, "cik": cik, "form": form, "period": "20251231", "fy": "2025", "fp": "FY",
            "filed": accepted[:10].replace("-", ""), "accepted": accepted, "prevrpt": "0", "detail": "1", **kw}


def value(adsh, v="100", tag="Assets", **kw):
    return {"adsh": adsh, "tag": tag, "version": "us-gaap/2025", "ddate": "20251231", "qtrs": "0", "uom": "USD",
            "segments": "", "coreg": "", "value": v, **kw}


def load(lake, filings, values, quarter=Q, source=None):
    source = source or FakeFundamentalsSource()
    source.add_quarter(quarter, filings=filings, values=values)
    import_fundamentals(lake, source)
    return source


def read(lake, engine, day, items=("total_assets",), ciks=("320193",), rule_version="v1"):
    return read_line_items(lake, engine, list(ciks), list(items), day, rule_version)


def values_on(lake, engine, day, **kw):
    return read(lake, engine, day, **kw)["value"].to_list()


def test_first_candidate_tag_wins_and_row_carries_tag_and_filing(lake, market_engine, rules):
    load(lake, [filing("A-1", "2026-11-23 10:00:00")], [value("A-1", "1", tag="AssetsNet"), value("A-1", "2", tag="Assets")])
    build_line_items(lake, rules)

    out = read(lake, market_engine, date(2026, 11, 24))

    assert out.height == 1
    row = out.row(0, named=True)
    assert (row["cik"], row["line_item"], row["period_end"], row["qtrs"]) == ("0000320193", "total_assets", date(2025, 12, 31), 0)
    assert (row["value"], row["tag"]) == (Decimal("2"), "Assets")
    assert (row["adsh"], row["form"], row["fiscal_year"], row["fiscal_period"], row["filing_date"]) == (
        "A-1", "10-K", 2025, "FY", date(2026, 11, 23))
    assert row["accepted_at"] == datetime(2026, 11, 23, 15, 0, tzinfo=timezone.utc)


def test_later_candidate_used_when_earlier_absent(lake, market_engine, rules):
    load(lake, [filing("A-1", "2026-11-23 10:00:00")], [value("A-1", "7", tag="AssetsNet")])
    build_line_items(lake, rules)

    out = read(lake, market_engine, date(2026, 11, 24))

    assert out["value"].to_list() == [Decimal("7")] and out["tag"].to_list() == ["AssetsNet"]


def test_segment_coreg_non_usd_and_custom_rows_are_ignored_and_no_match_gives_no_row(lake, market_engine, rules):
    load(lake, [filing("A-1", "2026-11-23 10:00:00")], [
        value("A-1", "1", segments="Product=Phone;"), value("A-1", "2", coreg="0000000123"), value("A-1", "3", uom="EUR"),
        value("A-1", "4", version="A-1"), value("A-1", "5", tag="Unrelated"),
    ])
    build_line_items(lake, rules)

    assert read(lake, market_engine, date(2026, 11, 24), items=["total_assets", "revenue"]).height == 0


def test_only_annual_and_quarterly_forms_and_their_amendments_make_line_items(lake, market_engine, rules):
    forms = ["10-K", "10-K/A", "10-Q", "10-Q/A", "10-KT", "10-KT/A", "10-QT", "10-QT/A", "20-F", "8-K", "40-F"]
    filings = [filing(f"A-{i}", "2026-11-23 10:00:00", cik=str(100 + i), form=f) for i, f in enumerate(forms)]
    load(lake, filings, [value(f"A-{i}") for i in range(len(forms))])
    build_line_items(lake, rules)

    out = read(lake, market_engine, date(2026, 11, 24), ciks=[str(100 + i) for i in range(len(forms))])

    assert sorted(out["adsh"].to_list()) == sorted(f"A-{i}" for i in range(8))


def test_every_period_a_filing_reports_is_built_and_durations_stay_apart(lake, market_engine, rules):
    load(lake, [filing("A-1", "2026-11-23 10:00:00")], [
        value("A-1", "1"), value("A-1", "2", ddate="20241231"), value("A-1", "3", tag="Revenues", qtrs="4"),
        value("A-1", "4", tag="Revenues", qtrs="1", ddate="20250930"), value("A-1", "5", tag="Revenues", qtrs="3", ddate="20250930"),
    ])
    build_line_items(lake, rules)

    out = read(lake, market_engine, date(2026, 11, 24), items=["total_assets", "revenue"]).sort(["line_item", "period_end", "qtrs"])

    assert out.select("line_item", "period_end", "qtrs", "value").rows() == [
        ("revenue", date(2025, 9, 30), 1, Decimal("4")), ("revenue", date(2025, 9, 30), 3, Decimal("5")),
        ("revenue", date(2025, 12, 31), 4, Decimal("3")),
        ("total_assets", date(2024, 12, 31), 0, Decimal("2")), ("total_assets", date(2025, 12, 31), 0, Decimal("1")),
    ]


def test_amendment_replaces_original_only_once_known(lake, market_engine, rules):
    load(lake, [filing("A-1", "2026-11-23 10:00:00"), filing("A-2", "2026-11-30 10:00:00", form="10-K/A")],
         [value("A-1", "100"), value("A-2", "110")])
    build_line_items(lake, rules)

    assert values_on(lake, market_engine, date(2026, 11, 30)) == [Decimal("100")]
    assert values_on(lake, market_engine, date(2026, 12, 1)) == [Decimal("110")]


def test_restatement_with_a_different_tag_replaces_from_the_later_filings_known_from(lake, market_engine, rules):
    revenue = "RevenueFromContractWithCustomerExcludingAssessedTax"
    load(lake, [filing("A-1", "2026-11-23 10:00:00"), filing("A-2", "2026-12-08 10:00:00", fy="2026")],
         [value("A-1", "100", tag="Revenues", qtrs="4"), value("A-2", "90", tag=revenue, qtrs="4")])
    build_line_items(lake, rules)

    before = read(lake, market_engine, date(2026, 12, 8), items=["revenue"])
    after = read(lake, market_engine, date(2026, 12, 9), items=["revenue"])

    assert (before["value"].to_list(), before["tag"].to_list()) == ([Decimal("100")], ["Revenues"])
    assert (after["value"].to_list(), after["tag"].to_list()) == ([Decimal("90")], [revenue])


@pytest.mark.parametrize("accepted, known_day", [
    ("2026-11-20 09:29:00", date(2026, 11, 20)),
    ("2026-11-20 09:31:00", date(2026, 11, 23)),
    ("2026-11-20 18:00:00", date(2026, 11, 23)),
    ("2026-11-25 17:00:00", date(2026, 11, 27)),
])
def test_open_boundary(lake, market_engine, rules, accepted, known_day):
    load(lake, [filing("A-1", accepted)], [value("A-1")])
    build_line_items(lake, rules)

    days = [date(2026, 11, 20), date(2026, 11, 23), date(2026, 11, 25), date(2026, 11, 27), date(2026, 11, 30)]
    assert [d for d in days if read(lake, market_engine, d).height] == [d for d in days if d >= known_day]


def test_ties_break_by_accession_number(lake, market_engine, rules):
    load(lake, [filing("A-2", "2026-11-23 10:00:00"), filing("A-1", "2026-11-23 10:00:00")], [value("A-2", "2"), value("A-1", "1")])
    build_line_items(lake, rules)

    assert values_on(lake, market_engine, date(2026, 11, 24)) == [Decimal("2")]


def test_empty_results_for_unknown_cik_or_line_item_early_day_and_empty_lake(lake, market_engine, rules):
    build_line_items(lake, rules)
    assert read(lake, market_engine, date(2026, 11, 24)).height == 0

    load(lake, [filing("A-1", "2026-11-23 10:00:00")], [value("A-1")])
    build_line_items(lake, rules)

    assert read(lake, market_engine, date(2026, 11, 24), ciks=["1"]).height == 0
    assert read(lake, market_engine, date(2026, 11, 24), items=["nope"]).height == 0
    assert read(lake, market_engine, date(2026, 11, 23)).height == 0
    assert read(lake, market_engine, date(2026, 11, 24), ciks=[], items=[]).height == 0


def test_unbuilt_rule_version_and_non_trading_day_raise(lake, market_engine, rules):
    load(lake, [filing("A-1", "2026-11-23 10:00:00")], [value("A-1")])
    build_line_items(lake, rules)

    with pytest.raises(LineItemError, match="v9"):
        read(lake, market_engine, date(2026, 11, 24), rule_version="v9")
    with pytest.raises(ValueError, match="trading day"):
        read(lake, market_engine, date(2026, 11, 28))


def test_building_twice_stores_nothing_new_and_picks_up_new_quarters(lake, market_engine, rules):
    source = load(lake, [filing("A-1", "2026-11-23 10:00:00")], [value("A-1", "1")])
    build_line_items(lake, rules)
    first = read(lake, market_engine, date(2026, 12, 1))
    build_line_items(lake, rules)

    assert read(lake, market_engine, date(2026, 12, 1)).equals(first)

    load(lake, [filing("B-1", "2026-12-02 10:00:00", cik="999")], [value("B-1", "5")], quarter=Quarter(2027, 1), source=source)
    build_line_items(lake, rules)

    assert values_on(lake, market_engine, date(2026, 12, 3), ciks=["320193", "999"]) == [Decimal("5"), Decimal("1")]  # ordered by CIK


def test_failure_partway_leaves_no_partial_line_items(lake, market_engine, rules, monkeypatch):
    from hundred_acre.market.fundamentals.line_items import build as build_module

    load(lake, [filing("A-1", "2026-11-23 10:00:00")], [value("A-1")])
    real_commit = build_module.commit
    monkeypatch.setattr(build_module, "commit", lambda con, *statements: real_commit(con, *statements, "SELECT error('boom')"))

    with pytest.raises(LineItemError, match="v1"):
        build_line_items(lake, rules)

    monkeypatch.undo()
    with pytest.raises(LineItemError, match="v1"):  # nothing was recorded either
        read(lake, market_engine, date(2026, 11, 24))
    build_line_items(lake, rules)
    assert values_on(lake, market_engine, date(2026, 11, 24)) == [Decimal("100")]


def test_ciks_accepted_bare_or_padded_and_returned_padded_with_exact_decimals(lake, market_engine, rules):
    load(lake, [filing("A-1", "2026-11-23 10:00:00", cik="0000320193")], [value("A-1", "123456789012345678.1234")])
    build_line_items(lake, rules)

    for cik in ("320193", "0000320193", 320193):
        out = read(lake, market_engine, date(2026, 11, 24), ciks=[cik])
        assert out["cik"].to_list() == ["0000320193"] and out["value"].to_list() == [Decimal("123456789012345678.1234")]


def test_malformed_rule_file_is_refused_naming_it(lake, rules):
    (rules / "v2.yaml").write_text("line_items:\n  total_assets:\n    tags: []\n")

    with pytest.raises(LineItemError, match="v2"):
        build_line_items(lake, rules)


RULES_V2 = RULES_V1.replace("[Assets, AssetsNet]", "[AssetsNet, Assets]")


def two_versions(rules):
    (rules / "v2.yaml").write_text(RULES_V2)


def test_rule_versions_build_side_by_side_and_differ_for_the_same_key(lake, market_engine, rules):
    two_versions(rules)
    load(lake, [filing("A-1", "2026-11-23 10:00:00")], [value("A-1", "1", tag="AssetsNet"), value("A-1", "2", tag="Assets")])
    build_line_items(lake, rules)

    assert values_on(lake, market_engine, date(2026, 11, 24), rule_version="v1") == [Decimal("2")]
    assert values_on(lake, market_engine, date(2026, 11, 24), rule_version="v2") == [Decimal("1")]


def test_new_quarter_extends_every_rule_version_and_leaves_earlier_days_unchanged(lake, market_engine, rules):
    two_versions(rules)
    source = load(lake, [filing("A-1", "2026-11-23 10:00:00")], [value("A-1", "1")])
    build_line_items(lake, rules)
    earlier = {v: read(lake, market_engine, date(2026, 12, 1), rule_version=v) for v in ("v1", "v2")}

    load(lake, [filing("B-1", "2026-12-02 10:00:00", cik="999")], [value("B-1", "5")], quarter=Quarter(2027, 1), source=source)
    build_line_items(lake, rules)

    for v in ("v1", "v2"):
        assert read(lake, market_engine, date(2026, 12, 1), rule_version=v).equals(earlier[v])
        assert values_on(lake, market_engine, date(2026, 12, 3), ciks=["999"], rule_version=v) == [Decimal("5")]


def test_changed_file_is_refused_and_nothing_is_written_for_that_version(lake, market_engine, rules):
    source = load(lake, [filing("A-1", "2026-11-23 10:00:00")], [value("A-1", "1")])
    build_line_items(lake, rules)
    (rules / "v1.yaml").write_text(RULES_V1 + "# edited\n")
    load(lake, [filing("B-1", "2026-12-02 10:00:00", cik="999")], [value("B-1", "5")], quarter=Quarter(2027, 1), source=source)

    with pytest.raises(LineItemError, match="v1"):
        build_line_items(lake, rules)

    assert read(lake, market_engine, date(2026, 12, 3), ciks=["999"]).height == 0


def test_changed_build_logic_version_is_refused_until_explicit_rebuild_of_that_version_only(lake, market_engine, rules, monkeypatch):
    from hundred_acre.market.fundamentals.line_items import build as build_module, rebuild_line_items

    two_versions(rules)
    source = load(lake, [filing("A-1", "2026-11-23 10:00:00")], [value("A-1", "1", tag="AssetsNet"), value("A-1", "2", tag="Assets")])
    build_line_items(lake, rules)
    monkeypatch.setattr(build_module, "BUILD_LOGIC_VERSION", build_module.BUILD_LOGIC_VERSION + 1)
    load(lake, [filing("B-1", "2026-12-02 10:00:00", cik="999")], [value("B-1", "5")], quarter=Quarter(2027, 1), source=source)

    with pytest.raises(LineItemError) as refused:
        build_line_items(lake, rules)
    assert "v1" in str(refused.value) and "v2" in str(refused.value)

    rebuild_line_items(lake, rules, "v1")

    assert values_on(lake, market_engine, date(2026, 12, 3), ciks=["320193"], rule_version="v1") == [Decimal("2")]
    assert values_on(lake, market_engine, date(2026, 12, 3), ciks=["999"], rule_version="v1") == [Decimal("5")]
    assert values_on(lake, market_engine, date(2026, 12, 3), ciks=["999"], rule_version="v2") == []
    with pytest.raises(LineItemError) as still:  # v1 is fine now; v2 is still refused
        build_line_items(lake, rules)
    assert "v2" in str(still.value) and "v1" not in str(still.value)
    rebuild_line_items(lake, rules, "v2")
    build_line_items(lake, rules)
    assert values_on(lake, market_engine, date(2026, 12, 3), ciks=["999"], rule_version="v2") == [Decimal("5")]
    assert values_on(lake, market_engine, date(2026, 12, 3), ciks=["320193"], rule_version="v2") == [Decimal("1")]


def test_refusal_does_not_stop_other_versions_and_error_names_every_refused_version(lake, market_engine, rules):
    two_versions(rules)
    (rules / "v3.yaml").write_text(RULES_V1)
    source = load(lake, [filing("A-1", "2026-11-23 10:00:00")], [value("A-1", "1")])
    build_line_items(lake, rules)
    (rules / "v1.yaml").write_text(RULES_V1 + "# a\n")
    (rules / "v3.yaml").write_text(RULES_V1 + "# b\n")
    load(lake, [filing("B-1", "2026-12-02 10:00:00", cik="999")], [value("B-1", "5")], quarter=Quarter(2027, 1), source=source)

    with pytest.raises(LineItemError) as refused:
        build_line_items(lake, rules)

    assert "v1" in str(refused.value) and "v3" in str(refused.value) and "v2" not in str(refused.value)
    assert values_on(lake, market_engine, date(2026, 12, 3), ciks=["999"], rule_version="v2") == [Decimal("5")]


def test_rebuild_of_an_unknown_rule_version_is_refused(lake, rules):
    from hundred_acre.market.fundamentals.line_items import rebuild_line_items

    with pytest.raises(LineItemError, match="v9"):
        rebuild_line_items(lake, rules, "v9")

def pre(adsh, tag, stmt, version="us-gaap/2025"):
    return {"adsh": adsh, "report": "2", "line": "1", "stmt": stmt, "inpth": "0", "rfile": "H", "tag": tag, "version": version,
            "plabel": tag}


def load_with_presentation(lake, filings, values, presentation):
    source = FakeFundamentalsSource()
    source.add_quarter(Q, filings=filings, values=values, presentation=presentation)
    import_fundamentals(lake, source)


def rules_file(tmp_path, body):
    directory = tmp_path / "rules"
    directory.mkdir(exist_ok=True)
    (directory / "v1.yaml").write_text(body)
    return directory


def test_statement_filter_skips_a_tag_shown_only_on_another_statement(lake, market_engine, tmp_path):
    rules = rules_file(tmp_path, "line_items:\n  total_assets:\n    statement: balance_sheet\n    tags: [Assets, AssetsNet]\n")
    load_with_presentation(
        lake, [filing("A-1", "2026-11-23 10:00:00")], [value("A-1", "1", tag="Assets"), value("A-1", "2", tag="AssetsNet")],
        [pre("A-1", "Assets", "IS"), pre("A-1", "AssetsNet", "BS")])
    build_line_items(lake, rules)

    out = read(lake, market_engine, date(2026, 11, 24))

    assert (out["value"].to_list(), out["tag"].to_list()) == ([Decimal("2")], ["AssetsNet"])


def test_tag_with_no_presentation_line_fails_the_statement_filter(lake, market_engine, tmp_path):
    rules = rules_file(tmp_path, "line_items:\n  total_assets:\n    statement: balance_sheet\n    tags: [Assets]\n")
    load(lake, [filing("A-1", "2026-11-23 10:00:00")], [value("A-1")])
    build_line_items(lake, rules)

    assert read(lake, market_engine, date(2026, 11, 24)).height == 0


def test_no_statement_filter_ignores_presentation(lake, market_engine, rules):
    load_with_presentation(lake, [filing("A-1", "2026-11-23 10:00:00")], [value("A-1", "1")], [pre("A-1", "Assets", "CF")])
    build_line_items(lake, rules)

    assert values_on(lake, market_engine, date(2026, 11, 24)) == [Decimal("1")]


def test_unit_filter_ignores_other_units(lake, market_engine, tmp_path):
    rules = rules_file(tmp_path, "line_items:\n  shares_x:\n    unit: shares\n    tags: [Sh]\n  usd_x:\n    tags: [Sh]\n")
    load(lake, [filing("A-1", "2026-11-23 10:00:00")], [value("A-1", "5", tag="Sh", uom="shares"), value("A-1", "9", tag="Sh")])
    build_line_items(lake, rules)

    out = read(lake, market_engine, date(2026, 11, 24), items=["shares_x", "usd_x"]).sort("line_item")

    assert out.select("line_item", "value").rows() == [("shares_x", Decimal("5")), ("usd_x", Decimal("9"))]


def test_instant_ignores_durations_and_flow_keeps_annual_and_ytd_apart(lake, market_engine, tmp_path):
    rules = rules_file(tmp_path, "line_items:\n  total_assets:\n    duration: instant\n    tags: [Assets]\n"
                                 "  revenue:\n    duration: flow\n    tags: [Revenues]\n")
    load(lake, [filing("A-1", "2026-11-23 10:00:00")], [
        value("A-1", "1", qtrs="0"), value("A-1", "2", qtrs="4"),
        value("A-1", "3", tag="Revenues", qtrs="4"), value("A-1", "4", tag="Revenues", qtrs="3"), value("A-1", "5", tag="Revenues", qtrs="0"),
    ])
    build_line_items(lake, rules)

    out = read(lake, market_engine, date(2026, 11, 24), items=["total_assets", "revenue"]).sort(["line_item", "qtrs"])

    assert out.select("line_item", "qtrs", "value").rows() == [
        ("revenue", 3, Decimal("4")), ("revenue", 4, Decimal("3")), ("total_assets", 0, Decimal("1"))]


@pytest.mark.parametrize("field, bad", [("statement", "nope"), ("unit", "eur"), ("duration", "weekly")])
def test_unknown_statement_unit_or_duration_fails_naming_file_and_line_item(lake, tmp_path, field, bad):
    rules = rules_file(tmp_path, f"line_items:\n  total_assets:\n    {field}: {bad}\n    tags: [Assets]\n")

    with pytest.raises(LineItemError, match=r"v1.*total_assets"):
        build_line_items(lake, rules)


RULES_SHARES = """\
line_items:
  shares_outstanding:
    builtin: shares_outstanding
"""


@pytest.fixture
def shares_rules(tmp_path):
    directory = tmp_path / "shares_rules"
    directory.mkdir()
    (directory / "v1.yaml").write_text(RULES_SHARES)
    return directory


def shares(adsh, v, segments="", **kw):
    return value(adsh, v, tag="CommonStockSharesOutstanding", uom="shares", segments=segments, **kw)


def shares_on(lake, engine, day="2026-11-24"):
    return read(lake, engine, date.fromisoformat(day), items=["shares_outstanding"])


def test_shares_outstanding_uses_consolidated_value_even_when_per_class_values_present(lake, market_engine, shares_rules):
    load(lake, [filing("A-1", "2026-11-23 10:00:00")], [
        shares("A-1", "300"), shares("A-1", "100", "ClassOfStock=ClassAMember;"), shares("A-1", "150", "ClassOfStock=ClassBMember;"),
    ])
    build_line_items(lake, shares_rules)

    out = shares_on(lake, market_engine)

    assert out["value"].to_list() == [Decimal("300")] and out["tag"].to_list() == ["CommonStockSharesOutstanding"]


def test_dual_class_filing_with_only_per_class_values_gives_their_sum(lake, market_engine, shares_rules):
    load(lake, [filing("A-1", "2026-11-23 10:00:00")], [
        shares("A-1", "100", "ClassOfStock=ClassAMember;"), shares("A-1", "150", "ClassOfStock=ClassBMember;"),
    ])
    build_line_items(lake, shares_rules)

    assert shares_on(lake, market_engine)["value"].to_list() == [Decimal("250")]


def test_other_dimensions_are_not_summed(lake, market_engine, shares_rules):
    load(lake, [filing("A-1", "2026-11-23 10:00:00"), filing("A-2", "2026-11-23 10:00:00", cik="999")], [
        shares("A-1", "100", "ClassOfStock=ClassAMember;"), shares("A-1", "7", "EquityComponents=CommonStockMember;"),
        shares("A-1", "9", "ClassOfStock=ClassBMember;EquityComponents=CommonStockMember;"),
        shares("A-2", "7", "EquityComponents=CommonStockMember;"),
    ])
    build_line_items(lake, shares_rules)

    out = read(lake, market_engine, date(2026, 11, 24), items=["shares_outstanding"], ciks=["320193", "999"])

    assert out.select("cik", "value").rows() == [("0000320193", Decimal("100"))]


def test_shares_sum_is_per_period_and_wins_point_in_time_like_any_line_item(lake, market_engine, shares_rules):
    load(lake, [filing("A-1", "2026-11-23 10:00:00"), filing("A-2", "2026-11-30 10:00:00", form="10-K/A")], [
        shares("A-1", "100", "ClassOfStock=ClassAMember;"), shares("A-1", "150", "ClassOfStock=ClassBMember;"),
        shares("A-1", "80", "ClassOfStock=ClassAMember;", ddate="20241231"),
        shares("A-2", "260"),
    ])
    build_line_items(lake, shares_rules)

    assert shares_on(lake, market_engine, "2026-11-30").sort("period_end")["value"].to_list() == [Decimal("80"), Decimal("250")]
    assert shares_on(lake, market_engine, "2026-12-01").sort("period_end")["value"].to_list() == [Decimal("80"), Decimal("260")]


def test_non_share_units_are_ignored_for_shares_outstanding(lake, market_engine, shares_rules):
    load(lake, [filing("A-1", "2026-11-23 10:00:00")], [value("A-1", "5", tag="CommonStockSharesOutstanding")])
    build_line_items(lake, shares_rules)

    assert shares_on(lake, market_engine).height == 0


def test_unknown_builtin_rule_fails_the_build_naming_it(lake, tmp_path):
    directory = tmp_path / "bad"
    directory.mkdir()
    (directory / "v3.yaml").write_text("line_items:\n  shares_outstanding:\n    builtin: nonsense_rule\n")

    with pytest.raises(LineItemError, match="nonsense_rule"):
        build_line_items(lake, directory)


def test_one_class_reported_in_two_segment_spellings_is_not_double_counted(lake, market_engine, shares_rules):
    load(lake, [filing("A-1", "2026-11-23 10:00:00")], [
        shares("A-1", "100", "ClassOfStock=ClassAMember;"), shares("A-1", "100", "ClassOfStock=ClassAMember"),
        shares("A-1", "150", "ClassOfStock=ClassBMember;"),
    ])
    build_line_items(lake, shares_rules)

    assert shares_on(lake, market_engine)["value"].to_list() == [Decimal("250")]


def test_yaml_and_yml_files_for_one_rule_version_are_refused_naming_it(lake, rules):
    (rules / "v1.yml").write_text(RULES_V1)

    with pytest.raises(LineItemError, match="v1"):
        build_line_items(lake, rules)


# --- CLI and weekly job wiring (#143) ---

def _cli(argv, engine, lake):
    from hundred_acre.market.cli import main
    return main(argv, engine=engine, lake=lake)


@pytest.fixture
def rules_dir(rules, monkeypatch):
    from hundred_acre.market.fundamentals.line_items import rules as rules_module
    monkeypatch.setattr(rules_module, "RULES_DIR", rules)
    return rules


def test_cli_build_reports_built_then_extended_without_sec_or_massive(lake, market_engine, rules_dir, capsys):
    load(lake, [filing("A-1", "2026-11-23 10:00:00")], [value("A-1")])

    assert _cli(["fundamentals", "line-items", "build"], market_engine, lake) == 0
    assert "v1: built" in capsys.readouterr().out
    assert values_on(lake, market_engine, date(2026, 11, 24)) == [Decimal("100")]

    assert _cli(["fundamentals", "line-items", "build"], market_engine, lake) == 0
    assert "v1: up to date" in capsys.readouterr().out


def test_cli_build_reports_extended_after_a_new_quarter(lake, market_engine, rules_dir, capsys):
    source = load(lake, [filing("A-1", "2026-11-23 10:00:00")], [value("A-1")])
    _cli(["fundamentals", "line-items", "build"], market_engine, lake)
    capsys.readouterr()
    source.add_quarter(Quarter(2027, 1), filings=[filing("A-2", "2027-01-05 10:00:00")], values=[value("A-2")])
    import_fundamentals(lake, source)

    assert _cli(["fundamentals", "line-items", "build"], market_engine, lake) == 0
    assert "v1: extended" in capsys.readouterr().out


def test_cli_rebuild_one_version_and_unknown_version_is_a_clear_error(lake, market_engine, rules_dir, capsys):
    load(lake, [filing("A-1", "2026-11-23 10:00:00")], [value("A-1")])
    _cli(["fundamentals", "line-items", "build"], market_engine, lake)
    capsys.readouterr()

    assert _cli(["fundamentals", "line-items", "build", "--rebuild", "v1"], market_engine, lake) == 0
    assert "v1: rebuilt" in capsys.readouterr().out

    assert _cli(["fundamentals", "line-items", "build", "--rebuild", "v9"], market_engine, lake) == 1
    assert "v9" in capsys.readouterr().err


def test_cli_build_of_a_refused_version_exits_nonzero_with_the_refusal(lake, market_engine, rules_dir, capsys):
    load(lake, [filing("A-1", "2026-11-23 10:00:00")], [value("A-1")])
    _cli(["fundamentals", "line-items", "build"], market_engine, lake)
    capsys.readouterr()
    (rules_dir / "v1.yaml").write_text(RULES_V1 + "  total_liabilities:\n    tags: [Liabilities]\n")

    assert _cli(["fundamentals", "line-items", "build"], market_engine, lake) == 1
    assert "file changed" in capsys.readouterr().err


def test_weekly_builds_line_items_after_the_import_and_a_failing_build_does_not_stop_it(lake, market_engine, rules_dir, caplog):
    from hundred_acre.market import jobs
    from hundred_acre.market.source import FakeMarketDataSource

    source = FakeFundamentalsSource()
    source.add_quarter(Quarter(2026, 4), filings=[filing("A-1", "2026-11-23 10:00:00")], values=[value("A-1")])
    jobs.run_weekly(FakeMarketDataSource(), date(2026, 11, 30), engine=market_engine, lake=lake, fundamentals_source=source)
    assert values_on(lake, market_engine, date(2026, 12, 1)) == [Decimal("100")]

    (rules_dir / "v1.yaml").write_text("not: [valid")
    with caplog.at_level("WARNING"):
        jobs.run_weekly(FakeMarketDataSource(), date(2026, 12, 7), engine=market_engine, lake=lake, fundamentals_source=source)
    assert any("Line Item build failed" in r.message for r in caplog.records)
