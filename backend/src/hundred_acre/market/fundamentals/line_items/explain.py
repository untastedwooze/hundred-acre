"""Explain Line Items (#144): for one Issuer on one trading day, why each Line Item has the value it has.

For every winning Line Item the explanation holds the chosen Reported Value (tag, value, Filing) and, from that same Filing,
every other row for one of the Line Item's candidate tags at the same period end and duration, with the reason it lost.
Candidates come from the Rule Version's file, so the file must still match the hash stored when the version was built.
Also resolves a ticker or CIK to the Issuer's CIK through the Securities and Issuers in Postgres.
"""

import re
from datetime import date
from pathlib import Path

import polars as pl
from sqlalchemy import Engine, text

from hundred_acre.market.fundamentals.importer import ensure_tables as ensure_fundamentals_tables
from hundred_acre.market.fundamentals.line_items.builtin_rules import SHARES_OUTSTANDING_TAG, SHARES_UNIT
from hundred_acre.market.fundamentals.line_items.errors import LineItemError
from hundred_acre.market.fundamentals.line_items.read import read_line_items
from hundred_acre.market.fundamentals.line_items.rules import STATEMENTS, UNITS, LineItemRule, load_rule_versions
from hundred_acre.market.fundamentals.line_items.store import ensure_tables
from hundred_acre.market.fundamentals.point_in_time import pad_ciks
from hundred_acre.market.lake import Lake

DEFAULT_RULES_DIR = Path(__file__).resolve().parents[5] / "line_item_rules"  # backend/line_item_rules

_CLASS_ONLY = re.compile(r"^ClassOfStock=[^=;]+;?$")
COLUMNS = ("line_item", "period_end", "qtrs", "role", "tag", "value", "adsh", "form", "accepted_at", "reason")
_SCHEMA = {"line_item": pl.String, "period_end": pl.Date, "qtrs": pl.Int32, "role": pl.String, "tag": pl.String,
           "value": pl.Decimal(28, 4), "adsh": pl.String, "form": pl.String, "accepted_at": pl.Datetime("us", "UTC"), "reason": pl.String}


def explain_line_items(lake: Lake, engine: Engine, cik: str | int, rule_version: str, as_of: date, *, rules: Path = DEFAULT_RULES_DIR) -> pl.DataFrame:
    """Each Line Item the Issuer has on trading day `as_of` under `rule_version`: the winner and the candidates that lost.

    Columns: line_item, period_end, qtrs, role, tag, value, adsh, form, accepted_at, reason. `role` is `chosen` (the winning
    Reported Value, reason null), `lost` (a candidate from the winning Filing, with the reason it lost) or `component` (a
    per-class share count summed into a chosen total). `cik` may be bare or zero-padded. No data gives an empty frame.
    Raises ValueError when `as_of` is not a trading day, LineItemError when `rule_version` is unbuilt, has no file in `rules`,
    or its file changed since it was built.
    """
    with lake.connect() as con:
        ensure_tables(con)
        stored = con.execute("SELECT file_hash FROM lake.line_items_rule_versions WHERE name = ?", [rule_version]).fetchall()
    if not stored:
        raise LineItemError(f"Rule Version {rule_version} has not been built")
    versions = {v.name: v for v in load_rule_versions(rules)}
    if rule_version not in versions:
        raise LineItemError(f"Rule Version {rule_version}: no such file in {rules}")
    version = versions[rule_version]
    if version.file_hash != stored[0][0]:
        raise LineItemError(f"Rule Version {rule_version}: file changed since it was built; cannot explain its stored Line Items")
    by_name = {r.name: r for r in version.rules}

    winners = read_line_items(lake, engine, [cik], list(by_name), as_of, rule_version)
    out = []
    with lake.connect() as con:
        ensure_fundamentals_tables(con)
        for w in winners.iter_rows(named=True):
            out.extend(_explain_winner(con, by_name[w["line_item"]], w))
    return pl.DataFrame(out, schema=_SCHEMA, orient="row")


def _explain_winner(con, rule: LineItemRule, w: dict) -> list[tuple]:
    chosen = (w["line_item"], w["period_end"], w["qtrs"], "chosen", w["tag"], w["value"], w["adsh"], w["form"], w["accepted_at"], None)
    tags = (SHARES_OUTSTANDING_TAG,) if rule.builtin else rule.tags
    unit = SHARES_UNIT if rule.builtin else UNITS[rule.unit]
    candidates = con.execute(
        "SELECT tag, version, custom, uom, segments, coreg, value FROM lake.fundamentals_reported_values "
        "WHERE adsh = ? AND period_end = ? AND qtrs = ? AND list_contains(?, tag) ORDER BY source_line NULLS LAST, value DESC",
        [w["adsh"], w["period_end"], w["qtrs"], list(tags)],
    ).fetchall()
    on_statement = set()
    if rule.statement:
        on_statement = set(con.execute(
            "SELECT tag, version FROM lake.fundamentals_presentation WHERE adsh = ? AND stmt = ?", [w["adsh"], STATEMENTS[rule.statement]]
        ).fetchall())
    consolidated = any(not (c[4] or "").strip() and not (c[5] or "").strip() and c[3] == unit and not c[2] for c in candidates)
    rows, chosen_taken = [], False
    for tag, tag_version, custom, uom, segments, coreg, value in candidates:
        qualified = bool((segments or "").strip() or (coreg or "").strip())
        if rule.builtin and _CLASS_ONLY.match((segments or "").strip()) and not (coreg or "").strip() and uom == unit and not custom:
            role = "lost" if consolidated else "component"
            reason = ("per-class value; the consolidated value is used when there is one" if consolidated
                      else "per-class value summed into the Issuer's share count")
        elif role_reason := _loss_reason(rule, tags, w, tag, tag_version, custom, uom, qualified, on_statement):
            role, reason = "lost", role_reason
        elif tag == w["tag"] and value == w["value"] and not chosen_taken and not qualified:
            chosen_taken = True
            continue
        else:
            role, reason = "lost", f"another row for {tag} in the same Filing; the first one in the data set wins"
        rows.append((w["line_item"], w["period_end"], w["qtrs"], role, tag, value, w["adsh"], w["form"], w["accepted_at"], reason))
    return [chosen, *rows]


def _loss_reason(rule, tags, w, tag, tag_version, custom, uom, qualified, on_statement) -> str | None:
    if qualified:
        return "qualified by a segment or co-registrant; only consolidated values count"
    if custom:
        return "custom (Issuer-defined) tag"
    expected = SHARES_UNIT if rule.builtin else UNITS[rule.unit]
    if uom != expected:
        return f"wrong unit ({uom}, expected {expected})"
    if rule.statement and (tag, tag_version) not in on_statement:
        return f"wrong statement (not shown on the {rule.statement.replace('_', ' ')} in this Filing)"
    if tag != w["tag"] and tags.index(tag) > tags.index(w["tag"]):
        return f"lower in the rule order than {w['tag']}"
    return None


def resolve_cik(engine: Engine, identifier: str, as_of: date) -> str:
    """The Issuer's CIK for a ticker or CIK (bare or zero-padded). A ticker is read as of `as_of`, else its most recent period.

    Raises LineItemError naming `identifier` when no Issuer matches.
    """
    with engine.connect() as conn:
        if identifier.isdigit():
            cik = pad_ciks([identifier])[0]
            if conn.execute(text("SELECT 1 FROM issuers WHERE cik = :c"), {"c": cik}).first() is None:
                raise LineItemError(f"unknown CIK {identifier}: no such Issuer")
            return cik
        row = conn.execute(
            text(
                "SELECT s.issuer_cik FROM ticker_periods p JOIN securities s USING (security_id) WHERE p.ticker = :t "
                "ORDER BY (p.valid_from IS NULL OR p.valid_from <= :d) AND (p.valid_to IS NULL OR p.valid_to >= :d) DESC, "
                "p.valid_from DESC NULLS LAST LIMIT 1"
            ),
            {"t": identifier.upper(), "d": as_of},
        ).first()
    if row is None:
        raise LineItemError(f"unknown ticker {identifier}: no Security has traded under it")
    if row[0] is None:
        raise LineItemError(f"ticker {identifier} has no Issuer (no CIK on its Security)")
    return row[0]
