from datetime import date, datetime, timezone

import pytest
from sqlalchemy import text

from hundred_acre.market.cli import main
from hundred_acre.market.fundamentals import FakeFundamentalsSource, import_fundamentals
from hundred_acre.market.fundamentals.line_items import LineItemError, build_line_items, explain_line_items
from test_line_items import Q, calendar, filing, load, pre, rules, value  # noqa: F401 (fixtures)

STATEMENT_RULES = """\
line_items:
  total_assets:
    tags: [Assets, AssetsNet]
    statement: balance_sheet
    duration: instant
"""
SHARES_RULES = "line_items:\n  shares_outstanding:\n    builtin: shares_outstanding\n"


def explain(lake, engine, rules, day=date(2026, 11, 24), cik="320193", rule_version="v1"):
    return explain_line_items(lake, engine, cik, rule_version, day, rules=rules)


def rows(df):
    return {(r["line_item"], r["tag"]): r for r in df.iter_rows(named=True)}


def rules_dir(tmp_path, body, name="r"):
    directory = tmp_path / name
    directory.mkdir()
    (directory / "v1.yaml").write_text(body)
    return directory


def shares(v, segments):
    return value("A-1", v, tag="CommonStockSharesOutstanding", uom="shares", segments=segments)


def test_explain_shows_the_chosen_tag_its_filing_and_each_loser_with_value_and_reason(lake, market_engine, rules):
    load(lake, [filing("A-1", "2026-11-23 10:00:00")], [value("A-1", "1", tag="AssetsNet"), value("A-1", "2", tag="Assets")])
    build_line_items(lake, rules)

    out = rows(explain(lake, market_engine, rules))

    won = out[("total_assets", "Assets")]
    assert (won["role"], str(won["value"]), won["adsh"], won["form"], won["reason"]) == ("chosen", "2.0000", "A-1", "10-K", None)
    assert won["accepted_at"].isoformat() == "2026-11-23T15:00:00+00:00"
    lost = out[("total_assets", "AssetsNet")]
    assert (lost["role"], str(lost["value"]), lost["adsh"]) == ("lost", "1.0000", "A-1")
    assert "lower in the rule order" in lost["reason"] and "Assets" in lost["reason"]
    assert len(out) == 2


def test_explain_gives_a_reason_for_segment_and_unit_losers(lake, market_engine, tmp_path):
    directory = rules_dir(tmp_path, STATEMENT_RULES)
    source = FakeFundamentalsSource()
    source.add_quarter(
        Q, filings=[filing("A-1", "2026-11-23 10:00:00")],
        values=[value("A-1", "9", tag="Assets"), value("A-1", "8", tag="Assets", segments="Segment=Retail;"),
                value("A-1", "7", tag="AssetsNet", uom="EUR")],
        presentation=[pre("A-1", "Assets", "BS"), pre("A-1", "AssetsNet", "BS")],
    )
    import_fundamentals(lake, source)
    build_line_items(lake, directory)

    df = explain(lake, market_engine, directory)

    reasons = {(r["tag"], str(r["value"])): r["reason"] for r in df.iter_rows(named=True) if r["role"] == "lost"}
    assert "segment" in reasons[("Assets", "8.0000")]
    assert "unit" in reasons[("AssetsNet", "7.0000")]


def test_explain_gives_a_wrong_statement_reason(lake, market_engine, tmp_path):
    directory = rules_dir(tmp_path, STATEMENT_RULES)
    source = FakeFundamentalsSource()
    source.add_quarter(
        Q, filings=[filing("A-1", "2026-11-23 10:00:00")], values=[value("A-1", "3", tag="Assets"), value("A-1", "4", tag="AssetsNet")],
        presentation=[pre("A-1", "Assets", "IS"), pre("A-1", "AssetsNet", "BS")],
    )
    import_fundamentals(lake, source)
    build_line_items(lake, directory)

    out = rows(explain(lake, market_engine, directory))

    assert out[("total_assets", "AssetsNet")]["role"] == "chosen"
    assert "statement" in out[("total_assets", "Assets")]["reason"]


def test_explain_follows_an_amendment_only_from_its_known_from(lake, market_engine, rules):
    load(lake, [filing("A-1", "2026-11-23 10:00:00"), filing("A-2", "2026-11-25 10:00:00", form="10-K/A")],
         [value("A-1", "1"), value("A-2", "2")])
    build_line_items(lake, rules)

    before = explain(lake, market_engine, rules, date(2026, 11, 25))
    after = explain(lake, market_engine, rules, date(2026, 11, 27))

    assert before["adsh"].to_list() == ["A-1"] and before["form"].to_list() == ["10-K"]
    assert after["adsh"].to_list() == ["A-2"] and after["form"].to_list() == ["10-K/A"]


def test_explain_of_an_unbuilt_rule_version_raises(lake, market_engine, rules):
    with pytest.raises(LineItemError, match="v9"):
        explain(lake, market_engine, rules, rule_version="v9")


def test_explain_with_a_cik_without_data_is_empty(lake, market_engine, rules):
    load(lake, [filing("A-1", "2026-11-23 10:00:00")], [value("A-1")])
    build_line_items(lake, rules)

    assert explain(lake, market_engine, rules, cik="999").height == 0


def test_explain_of_a_dual_class_sum_lists_the_class_values_as_components(lake, market_engine, tmp_path):
    directory = rules_dir(tmp_path, SHARES_RULES)
    load(lake, [filing("A-1", "2026-11-23 10:00:00")], [shares("100", "ClassOfStock=ClassAMember;"), shares("150", "ClassOfStock=ClassBMember;")])
    build_line_items(lake, directory)

    df = explain(lake, market_engine, directory)

    assert sorted((r["role"], str(r["value"])) for r in df.iter_rows(named=True)) == [
        ("chosen", "250.0000"), ("component", "100.0000"), ("component", "150.0000")]


def test_explain_of_a_consolidated_share_count_shows_class_values_as_losers(lake, market_engine, tmp_path):
    directory = rules_dir(tmp_path, SHARES_RULES)
    load(lake, [filing("A-1", "2026-11-23 10:00:00")], [shares("300", ""), shares("100", "ClassOfStock=ClassAMember;")])
    build_line_items(lake, directory)

    df = explain(lake, market_engine, directory)

    assert sorted((r["role"], str(r["value"])) for r in df.iter_rows(named=True)) == [("chosen", "300.0000"), ("lost", "100.0000")]


def add_issuer(engine, cik, ticker, valid_from=None, valid_to=None):
    with engine.begin() as conn:
        conn.execute(text("INSERT INTO issuers (cik, name) VALUES (:c, 'Apple') ON CONFLICT DO NOTHING"), {"c": cik})
        sid = conn.execute(text("INSERT INTO securities (verified, issuer_cik) VALUES (true, :c) RETURNING security_id"), {"c": cik}).scalar_one()
        conn.execute(text("INSERT INTO ticker_periods (ticker, security_id, valid_from, valid_to) VALUES (:t, :s, :f, :e)"),
                     {"t": ticker, "s": sid, "f": valid_from, "e": valid_to})


def cli(argv, market_engine, lake, rules, capsys, **kw):
    code = main(["fundamentals", "line-items", "explain", *argv, "--rules", str(rules)], engine=market_engine, lake=lake, **kw)
    captured = capsys.readouterr()
    return code, captured.out, captured.err


def test_cli_ticker_and_cik_give_the_same_output(lake, market_engine, rules, capsys):
    load(lake, [filing("A-1", "2026-11-23 10:00:00")], [value("A-1", "1", tag="AssetsNet"), value("A-1", "2", tag="Assets")])
    build_line_items(lake, rules)
    add_issuer(market_engine, "0000320193", "AAPL")
    args = ["--rule-version", "v1", "--as-of", "2026-11-24"]

    by_ticker = cli(["AAPL", *args], market_engine, lake, rules, capsys)
    by_cik = cli(["320193", *args], market_engine, lake, rules, capsys)
    padded = cli(["0000320193", *args], market_engine, lake, rules, capsys)

    assert by_ticker[0] == 0 and by_ticker == by_cik == padded
    out = by_ticker[1]
    assert "total_assets" in out and "Assets" in out and "A-1" in out and "10-K" in out and "AssetsNet" in out
    assert "lower in the rule order" in out


def test_cli_unknown_ticker_or_cik_exits_with_a_clear_error(lake, market_engine, rules, capsys):
    load(lake, [filing("A-1", "2026-11-23 10:00:00")], [value("A-1")])
    build_line_items(lake, rules)
    args = ["--rule-version", "v1", "--as-of", "2026-11-24"]

    code, out, err = cli(["NOPE", *args], market_engine, lake, rules, capsys)
    assert (code, out) == (1, "") and "NOPE" in err
    code, out, err = cli(["123456", *args], market_engine, lake, rules, capsys)
    assert (code, out) == (1, "") and "123456" in err


def test_cli_unbuilt_rule_version_exits_with_a_clear_error(lake, market_engine, rules, capsys):
    add_issuer(market_engine, "0000320193", "AAPL")

    code, out, err = cli(["AAPL", "--rule-version", "v9", "--as-of", "2026-11-24"], market_engine, lake, rules, capsys)

    assert code == 1 and "v9" in err and "not been built" in err


def test_cli_defaults_to_the_latest_trading_day(lake, market_engine, rules, capsys):
    load(lake, [filing("A-1", "2026-11-23 10:00:00")], [value("A-1", "2")])
    build_line_items(lake, rules)
    add_issuer(market_engine, "0000320193", "AAPL")
    clock = lambda: datetime(2026, 12, 8, 12, 0, tzinfo=timezone.utc).timestamp()  # noqa: E731

    code, out, err = cli(["AAPL", "--rule-version", "v1"], market_engine, lake, rules, capsys, clock=clock)

    assert code == 0 and "as of 2026-12-07" in out and "A-1" in out
