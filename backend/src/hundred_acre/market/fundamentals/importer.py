"""Fundamentals in DuckLake (#130, ADR-0002/0010): SEC quarters stored exactly as filed, never rewritten.

All tables are append-only. Each quarter is one DuckLake commit holding its rows and its imported-quarters record, so a
quarter is either fully there (and recorded) or not at all. A recorded quarter is never downloaded or checked again.

Tables (prefix `fundamentals_`): `quarters` (the record), `filings`, `reported_values`, `tag_definitions`, `presentation`. Every row carries its `quarter`.
Later tickets add tables by extending `ParsedQuarter.tables()`; they get written in the same commit automatically.
New record columns (per-table row counts) are added with `ALTER TABLE ... ADD COLUMN IF NOT EXISTS` in `_ensure_tables`.
"""

import hashlib
from dataclasses import dataclass
from datetime import datetime, timezone

import polars as pl

from hundred_acre.market.fundamentals.parse import ParseError, parse_quarter
from hundred_acre.market.fundamentals.source import FundamentalsError, FundamentalsSource, Quarter
from hundred_acre.market.lake import Lake, commit

FIRST_QUARTER = Quarter(2009, 2)  # the first quarter with XBRL financial statement data

_DDL = (
    """CREATE TABLE IF NOT EXISTS lake.fundamentals_quarters (
        quarter VARCHAR, sha256 VARCHAR, size_bytes BIGINT, filings BIGINT, reported_values BIGINT, imported_at TIMESTAMPTZ
    )""",
    """CREATE TABLE IF NOT EXISTS lake.fundamentals_filings (
        quarter VARCHAR, adsh VARCHAR, cik VARCHAR, form VARCHAR, fiscal_year INTEGER, fiscal_period VARCHAR,
        period_end DATE, filing_date DATE, accepted_at TIMESTAMPTZ, prevrpt BOOLEAN, detail BOOLEAN
    )""",
    """CREATE TABLE IF NOT EXISTS lake.fundamentals_tag_definitions (
        quarter VARCHAR, tag VARCHAR, version VARCHAR, custom BOOLEAN, abstract BOOLEAN, datatype VARCHAR, iord VARCHAR,
        crdr VARCHAR, tlabel VARCHAR, doc VARCHAR
    )""",
    """CREATE TABLE IF NOT EXISTS lake.fundamentals_presentation (
        quarter VARCHAR, adsh VARCHAR, report INTEGER, line INTEGER, stmt VARCHAR, inpth BOOLEAN, rfile VARCHAR,
        tag VARCHAR, version VARCHAR, plabel VARCHAR, negating BOOLEAN
    )""",
    # Record counts added after #130 shipped; ALTER keeps an already-populated record table working.
    "ALTER TABLE lake.fundamentals_quarters ADD COLUMN IF NOT EXISTS tag_definitions BIGINT DEFAULT 0",
    "ALTER TABLE lake.fundamentals_quarters ADD COLUMN IF NOT EXISTS presentation BIGINT DEFAULT 0",
    """CREATE TABLE IF NOT EXISTS lake.fundamentals_reported_values (
        quarter VARCHAR, adsh VARCHAR, tag VARCHAR, version VARCHAR, custom BOOLEAN, period_end DATE, qtrs INTEGER,
        uom VARCHAR, segments VARCHAR, coreg VARCHAR, value DECIMAL(28, 4)
    )""",
)


@dataclass(frozen=True)
class ImportedQuarter:
    quarter: Quarter
    sha256: str
    size_bytes: int
    filings: int
    reported_values: int
    tag_definitions: int
    presentation: int
    imported_at: datetime


def _ensure_tables(con) -> None:
    for ddl in _DDL:
        con.execute(ddl)


def imported_quarters(lake: Lake) -> list[ImportedQuarter]:
    """The imported-quarters record, oldest quarter first."""
    with lake.connect() as con:
        _ensure_tables(con)
        rows = con.sql(
            "SELECT quarter, sha256, size_bytes, filings, reported_values, tag_definitions, presentation, imported_at FROM lake.fundamentals_quarters"
        ).pl().rows()
    return sorted((ImportedQuarter(Quarter.parse(r[0]), *r[1:]) for r in rows), key=lambda r: r.quarter)


def import_fundamentals(lake: Lake, source: FundamentalsSource) -> list[ImportedQuarter]:
    """Import every published quarter (2009Q2 onward) not yet recorded, oldest first, one commit each.

    Returns what this run imported (empty when everything was already recorded). A quarter that cannot be fetched or
    parsed raises FundamentalsError naming it, with the quarters already committed in `.imported`; they are kept and
    the next run resumes at the failed quarter.
    """
    done = {r.quarter for r in imported_quarters(lake)}
    todo = sorted(q for q in source.published_quarters() if q >= FIRST_QUARTER and q not in done)
    imported: list[ImportedQuarter] = []
    for quarter in todo:
        try:
            imported.append(_import_quarter(lake, source, quarter))
        except FundamentalsError as exc:
            raise FundamentalsError(str(exc), quarter, imported) from exc
        except ParseError as exc:
            raise FundamentalsError(f"{quarter}: {exc}", quarter, imported) from exc
    return imported


def _import_quarter(lake: Lake, source: FundamentalsSource, quarter: Quarter) -> ImportedQuarter:
    payload = source.fetch(quarter)
    tables = parse_quarter(payload).tables()
    record = ImportedQuarter(
        quarter, hashlib.sha256(payload).hexdigest(), len(payload), tables["filings"].height,
        tables["reported_values"].height, tables["tag_definitions"].height, tables["presentation"].height, datetime.now(timezone.utc),
    )
    statements = []
    with lake.connect() as con:
        _ensure_tables(con)
        for name, df in tables.items():
            con.register(f"incoming_{name}", df.with_columns(quarter=pl.lit(str(quarter))).select(_columns(con, name)).to_arrow())
            statements.append(f"INSERT INTO lake.fundamentals_{name} SELECT * FROM incoming_{name}")
        statements.append((
            "INSERT INTO lake.fundamentals_quarters (quarter, sha256, size_bytes, filings, reported_values, "
            "tag_definitions, presentation, imported_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
            [str(quarter), record.sha256, record.size_bytes, record.filings, record.reported_values,
             record.tag_definitions, record.presentation, record.imported_at],
        ))
        commit(con, *statements)
    return record


def _columns(con, name: str) -> list[str]:
    """The stored table's column order (`quarter` first), so a parsed DataFrame inserts positionally."""
    return [r[0] for r in con.execute(
        "SELECT column_name FROM duckdb_columns() WHERE database_name = 'lake' AND table_name = ? ORDER BY column_index",
        [f"fundamentals_{name}"],
    ).fetchall()]


def read_filings(lake: Lake) -> pl.DataFrame:
    """Every stored Filing as filed (accepted_at in UTC), oldest acceptance first. For checks; #131 adds the point-in-time read."""
    with lake.connect() as con:
        _ensure_tables(con)
        return con.sql("SELECT * FROM lake.fundamentals_filings ORDER BY accepted_at, adsh").pl()


def read_filed_values(lake: Lake) -> pl.DataFrame:
    """Every stored Reported Value as filed, regardless of what was known when. For checks; #131 adds the point-in-time read."""
    with lake.connect() as con:
        _ensure_tables(con)
        return con.sql("SELECT * FROM lake.fundamentals_reported_values ORDER BY quarter, adsh, tag, period_end, qtrs, uom, segments, coreg").pl()


def read_tag_definitions(lake: Lake) -> pl.DataFrame:
    """Every stored tag definition as filed (standard and custom), per quarter. For #41's concept mapping and checks."""
    with lake.connect() as con:
        _ensure_tables(con)
        return con.sql("SELECT * FROM lake.fundamentals_tag_definitions ORDER BY quarter, tag, version").pl()


def read_presentation(lake: Lake) -> pl.DataFrame:
    """Every stored statement presentation line as filed, per quarter."""
    with lake.connect() as con:
        _ensure_tables(con)
        return con.sql("SELECT * FROM lake.fundamentals_presentation ORDER BY quarter, adsh, report, line, tag, version").pl()
