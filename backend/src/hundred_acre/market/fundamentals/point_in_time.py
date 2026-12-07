"""Point-in-time read of Reported Values (#131, ADR-0010): what was known on a trading day, and nothing later.

A Filing is Known From exactly when its acceptance is strictly before the regular-session open of the trading day
being read (Trading Calendar, Postgres). Among a reporting key's values from known Filings the latest acceptance
wins, ties broken by the greater accession number. The key is CIK, tag, standard vs custom, period end, duration
(qtrs), unit, segments and co-registrant; the taxonomy version is deliberately not part of it.

If one Filing itself holds several rows for the same key (rare, with differing values), the row that appears first in
that quarter's `num.txt` (`source_line`, lowest) wins: a rule that does not depend on the value's size or sign. Rows
stored before `source_line` existed have none; among those the greater value wins, only to keep the read deterministic.
"""

from collections.abc import Sequence
from datetime import date, datetime

import polars as pl
from sqlalchemy import Engine

from hundred_acre.market.fundamentals.importer import ensure_tables
from hundred_acre.market.lake import Lake
from hundred_acre.market.trading_calendar import read_trading_calendar

_COLUMNS = (
    "cik", "tag", "custom", "period_end", "qtrs", "uom", "segments", "coreg", "value",
    "adsh", "form", "accepted_at", "fiscal_year", "fiscal_period", "filing_date",
)


def regular_session_open(engine: Engine, as_of: date) -> datetime:
    """The regular-session open (UTC) of trading day `as_of`: a Filing is Known From that day only if accepted strictly before it.

    Shared by every point-in-time read (Reported Values, Line Items). Raises ValueError when `as_of` is not a trading day.
    """
    day = read_trading_calendar(engine, as_of, as_of)
    if not day.height:
        raise ValueError(f"{as_of} is not a trading day in the Trading Calendar")
    return day["open"][0]


def pad_ciks(ciks: Sequence[str | int]) -> list[str]:
    """CIKs in the Issuers table's format: bare or zero-padded in, 10-digit zero-padded text out."""
    return [str(c).zfill(10) for c in ciks]


def read_reported_values(lake: Lake, engine: Engine, ciks: Sequence[str], tags: Sequence[str], as_of: date) -> pl.DataFrame:
    """The winning Reported Value per reporting key as of trading day `as_of`, with its Filing's details.

    `ciks` may be bare or zero-padded. Unknown CIKs or tags, or a day before any Filing, give an empty frame.
    Raises ValueError when `as_of` is not a trading day in the Trading Calendar.
    """
    opens_at = regular_session_open(engine, as_of)
    padded = pad_ciks(ciks)
    with lake.connect() as con:
        ensure_tables(con)
        con.register("wanted_ciks", pl.DataFrame({"cik": padded}, schema={"cik": pl.String}).to_arrow())
        con.register("wanted_tags", pl.DataFrame({"tag": list(tags)}, schema={"tag": pl.String}).to_arrow())
        return con.sql(
            f"""SELECT {", ".join(_COLUMNS)} FROM (
                SELECT f.cik, v.tag, v.custom, v.period_end, v.qtrs, v.uom, v.segments, v.coreg, v.value,
                       f.adsh, f.form, f.accepted_at, f.fiscal_year, f.fiscal_period, f.filing_date,
                       row_number() OVER (
                           PARTITION BY f.cik, v.tag, v.custom, v.period_end, v.qtrs, v.uom, v.segments, v.coreg
                           ORDER BY f.accepted_at DESC, f.adsh DESC, v.source_line ASC NULLS LAST, v.value DESC
                       ) AS rank
                FROM lake.fundamentals_reported_values v
                JOIN lake.fundamentals_filings f ON f.adsh = v.adsh
                WHERE f.accepted_at < ? AND f.cik IN (SELECT cik FROM wanted_ciks) AND v.tag IN (SELECT tag FROM wanted_tags)
            ) WHERE rank = 1
            ORDER BY cik, tag, custom, period_end, qtrs, uom, segments, coreg""",
            params=[opens_at],
        ).pl()
