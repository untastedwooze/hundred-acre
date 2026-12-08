"""Build Line Items from stored Reported Values under each Rule Version (#139).

Within a Filing, for each Line Item, period end and duration, the first candidate tag present wins. Only consolidated
(no segments, no co-registrant), standard-tag rows from 10-K/10-Q/10-KT/10-QT Filings and their amendments count, in the
Line Item's unit (USD by default). A Line Item may also require its tag on a statement in the Filing's presentation, and
a duration kind (instant: zero duration only; flow: any non-zero duration, each kept as its own key).
Which Filing wins across Filings is decided at read time (read.py), not here: every Filing's choice is stored.

A Rule Version is built from the imported quarters after its recorded `last_quarter` (all of them the first time), in one
commit holding the new rows and the version's record; a second run with no new quarter stores nothing.
"""

import logging
from datetime import datetime, timezone
from pathlib import Path

import polars as pl

from hundred_acre.market.fundamentals.importer import ensure_tables as ensure_fundamentals_tables, imported_quarters
from hundred_acre.market.fundamentals.line_items.builtin_rules import BUILTIN_RULES
from hundred_acre.market.fundamentals.line_items.errors import LineItemError
from hundred_acre.market.fundamentals.line_items.rules import STATEMENTS, UNITS, RuleVersion, load_rule_versions
from hundred_acre.market.fundamentals.line_items.store import ensure_tables
from hundred_acre.market.fundamentals.source import Quarter
from hundred_acre.market.lake import Lake, commit

log = logging.getLogger(__name__)

BUILD_LOGIC_VERSION = 1  # bump by hand when a code change alters any Rule Version's output (ADR-0011)
LINE_ITEM_FORMS = ("10-K", "10-Q", "10-KT", "10-QT", "10-K/A", "10-Q/A", "10-KT/A", "10-QT/A")


def build_line_items(lake: Lake, rules: Path) -> list[tuple[str, str]]:
    """Build or extend every Rule Version in the `rules` directory, one atomic commit each.

    A version never built is built across all history; a built one is extended with quarters imported since. A version
    whose file hash or build-logic version differs from what was stored is refused (nothing written for it) until
    `rebuild_line_items`. One version's refusal or failure does not stop the others; afterwards one LineItemError names
    every version that was refused or failed (its `results` holds the others). A malformed file fails before any commit.
    Returns (version, "built" | "extended" | "up to date") per version.
    """
    versions = load_rule_versions(rules)  # all files parsed first, so a bad file fails before any commit
    problems, results = [], []
    for version in versions:
        try:
            results.append((version.name, _build(lake, version)))
        except LineItemError as exc:
            problems.append(str(exc))
    if problems:
        error = LineItemError("; ".join(problems))
        error.results = results
        raise error
    return results


def rebuild_line_items(lake: Lake, rules: Path, rule_version: str) -> None:
    """Drop one Rule Version's stored Line Items and build it again from scratch, recording the new hash and build-logic version.

    Other Rule Versions are untouched. The drop and rebuild are one commit. Raises LineItemError for an unknown version.
    """
    versions = {v.name: v for v in load_rule_versions(rules)}
    if rule_version not in versions:
        raise LineItemError(f"Rule Version {rule_version}: no such file in {rules}")
    _build(lake, versions[rule_version], rebuild=True)


def _build(lake: Lake, version: RuleVersion, rebuild: bool = False) -> str:
    try:
        with lake.connect() as con:
            ensure_fundamentals_tables(con)
            ensure_tables(con)
            recorded = con.execute(
                "SELECT last_quarter, file_hash, build_logic_version FROM lake.line_items_rule_versions WHERE name = ?", [version.name]
            ).fetchall()
            if recorded and not rebuild:
                _, stored_hash, stored_logic = recorded[0]
                if stored_hash != version.file_hash:
                    raise LineItemError(f"Rule Version {version.name}: file changed since it was first built; refusing to extend it "
                                        "(add a new Rule Version instead of editing one)")
                if stored_logic != BUILD_LOGIC_VERSION:
                    raise LineItemError(f"Rule Version {version.name}: built with build-logic version {stored_logic}, current is "
                                        f"{BUILD_LOGIC_VERSION}; rebuild it explicitly")
            reset = ((_DELETE_VALUES, [version.name]), (_DELETE_RECORD, [version.name])) if rebuild else ()
            if rebuild:
                recorded = []
            last = Quarter.parse(recorded[0][0]) if recorded and recorded[0][0] else None
            pending = [r.quarter for r in imported_quarters(lake) if last is None or r.quarter > last]
            if recorded and not pending:
                return "up to date"
            now = datetime.now(timezone.utc)
            con.register("rule_tags", _rule_tags(version).to_arrow())
            con.register("pending_quarters", pl.DataFrame({"quarter": [str(q) for q in pending]}, schema={"quarter": pl.String}).to_arrow())
            con.register("line_item_forms", pl.DataFrame({"form": list(LINE_ITEM_FORMS)}).to_arrow())
            if recorded:
                record = ("UPDATE lake.line_items_rule_versions SET last_built_at = ?, last_quarter = ? WHERE name = ?",
                          [now, str(max(pending)), version.name])
            else:
                record = ("INSERT INTO lake.line_items_rule_versions VALUES (?, ?, ?, ?, ?, ?)",
                          [version.name, version.file_hash, BUILD_LOGIC_VERSION, now, now, str(max(pending)) if pending else None])
            builtins = [(BUILTIN_RULES[r.builtin], [version.name, version.name]) for r in version.rules if r.builtin]
            tag_rules = [(_INSERT_VALUES, [version.name])] if any(not r.builtin for r in version.rules) else []
            commit(con, *reset, *tag_rules, *builtins, record)
            return "extended" if recorded else "built"
    except LineItemError:
        raise
    except Exception as exc:
        raise LineItemError(f"Rule Version {version.name}: build failed: {exc}") from exc


_DELETE_VALUES = "DELETE FROM lake.line_items_values WHERE rule_version = ?"
_DELETE_RECORD = "DELETE FROM lake.line_items_rule_versions WHERE name = ?"


def _rule_tags(version: RuleVersion) -> pl.DataFrame:
    rows = [(rule.name, tag, rank, STATEMENTS.get(rule.statement), UNITS[rule.unit], rule.duration)
            for rule in version.rules if not rule.builtin for rank, tag in enumerate(rule.tags)]
    schema = {"line_item": pl.String, "tag": pl.String, "rank": pl.Int32, "stmt": pl.String, "uom": pl.String, "duration": pl.String}
    return pl.DataFrame(rows, schema=schema, orient="row")


_INSERT_VALUES = """
INSERT INTO lake.line_items_values
SELECT ?, adsh, line_item, period_end, qtrs, value, tag FROM (
    SELECT v.adsh, t.line_item, v.period_end, v.qtrs, v.value, v.tag,
           row_number() OVER (
               PARTITION BY v.adsh, t.line_item, v.period_end, v.qtrs
               ORDER BY t.rank, v.source_line ASC NULLS LAST, v.value DESC
           ) AS pick
    FROM lake.fundamentals_reported_values v
    JOIN lake.fundamentals_filings f ON f.adsh = v.adsh
    JOIN rule_tags t ON t.tag = v.tag
    WHERE f.quarter IN (SELECT quarter FROM pending_quarters)
      AND f.form IN (SELECT form FROM line_item_forms)
      AND v.uom = t.uom AND NOT v.custom
      AND (t.duration IS NULL OR (t.duration = 'instant') = (v.qtrs = 0))
      AND (t.stmt IS NULL OR EXISTS (
          SELECT 1 FROM lake.fundamentals_presentation p
          WHERE p.adsh = v.adsh AND p.tag = v.tag AND p.version = v.version AND p.stmt = t.stmt))
      AND COALESCE(v.segments, '') = '' AND COALESCE(v.coreg, '') = ''
) WHERE pick = 1
"""
