"""Point-in-time read of Line Items (#139): the same winning rule as `read_reported_values`.

A Filing is known on trading day D only if accepted strictly before D's regular-session open; among known Filings the
latest acceptance wins per CIK, Line Item, period end and duration, ties broken by the greater accession number.
"""

from collections.abc import Sequence
from datetime import date

import polars as pl
from sqlalchemy import Engine

from hundred_acre.market.fundamentals.importer import ensure_tables as ensure_fundamentals_tables
from hundred_acre.market.fundamentals.line_items.errors import LineItemError
from hundred_acre.market.fundamentals.line_items.store import ensure_tables
from hundred_acre.market.fundamentals.point_in_time import pad_ciks, regular_session_open
from hundred_acre.market.lake import Lake


def read_line_items(
    lake: Lake, engine: Engine, ciks: Sequence[str | int], line_items: Sequence[str], as_of: date, rule_version: str,
) -> pl.DataFrame:
    """The winning Line Item per CIK, Line Item, period end and duration (`qtrs`) as known on trading day `as_of`.

    Columns: cik, line_item, period_end, qtrs, value, tag, adsh, form, accepted_at, fiscal_year, fiscal_period, filing_date.
    `ciks` may be bare or zero-padded. Unknown CIKs or Line Items, or a day before any Filing, give an empty frame.
    Raises ValueError when `as_of` is not a trading day, LineItemError when `rule_version` has not been built.
    """
    opens_at = regular_session_open(engine, as_of)
    with lake.connect() as con:
        ensure_fundamentals_tables(con)
        ensure_tables(con)
        if not con.execute("SELECT 1 FROM lake.line_items_rule_versions WHERE name = ?", [rule_version]).fetchall():
            raise LineItemError(f"Rule Version {rule_version} has not been built")
        con.register("wanted_ciks", pl.DataFrame({"cik": pad_ciks(ciks)}, schema={"cik": pl.String}).to_arrow())
        con.register("wanted_items", pl.DataFrame({"line_item": list(line_items)}, schema={"line_item": pl.String}).to_arrow())
        return con.sql(
            """SELECT cik, line_item, period_end, qtrs, value, tag, adsh, form, accepted_at, fiscal_year, fiscal_period, filing_date FROM (
                SELECT f.cik, l.line_item, l.period_end, l.qtrs, l.value, l.tag, f.adsh, f.form, f.accepted_at,
                       f.fiscal_year, f.fiscal_period, f.filing_date,
                       row_number() OVER (
                           PARTITION BY f.cik, l.line_item, l.period_end, l.qtrs ORDER BY f.accepted_at DESC, f.adsh DESC
                       ) AS rank
                FROM lake.line_items_values l
                JOIN lake.fundamentals_filings f ON f.adsh = l.adsh
                WHERE l.rule_version = ? AND f.accepted_at < ?
                  AND f.cik IN (SELECT cik FROM wanted_ciks) AND l.line_item IN (SELECT line_item FROM wanted_items)
            ) WHERE rank = 1
            ORDER BY cik, line_item, period_end, qtrs""",
            params=[rule_version, opens_at],
        ).pl()
