"""Per-quarter parsing of one Financial Statement Data Set zip (#130), strict and free of any storage concern.

`parse_quarter` turns the zip into one DataFrame per stored table. `tag.txt` (tag definitions) and `pre.txt`
(statement presentation) are kept as filed too (#132).

Format notes (SEC, "Financial Statement and Notes Data Sets" documentation, https://www.sec.gov/files/aqfs.pdf, and the
data set page https://www.sec.gov/data-research/sec-markets-data/financial-statement-data-sets):
- Files are tab-delimited with a header row and a field holding tabs is wrapped in `"`; `sub.txt` is one row per Filing, `num.txt` one per value.
- `tag.txt`: one row per tag definition used in the quarter (standard and custom): tag, version, custom, abstract,
  datatype, iord, crdr, tlabel, doc. `pre.txt`: one row per statement line of a Filing: adsh, report, line, stmt,
  inpth, rfile, tag, version, plabel, and `negating` (added to the sets later, so optional).
- CIKs are bare integers; we store the Issuers table's 10-digit zero-padded text.
- Dates are `yyyymmdd`; `value` is NUMERIC(28,4), so we store DECIMAL(28,4), never a float.
- TIME ZONE OF `accepted` ("yyyy-mm-dd hh:mm:ss"): the documentation says only "Filings accepted after 5:30pm EST are
  considered filed on the following business day", i.e. EDGAR's own Eastern wall clock (it observes daylight saving;
  "EST" there means Eastern time, not a fixed UTC-5). It is not UTC. Checked against the real 2024Q1 set: acceptance
  hours run 06:00 to 22:00 and peak at 16:00-17:00, which matches EDGAR's Eastern business hours and could not be a
  UTC clock. So `accepted` is read as America/New_York and converted to UTC.
"""

import io
import zipfile
from dataclasses import dataclass

import polars as pl

SUB_COLUMNS = ("adsh", "cik", "form", "period", "fy", "fp", "filed", "accepted", "prevrpt", "detail")
SUB_OPTIONAL: tuple[str, ...] = ()
NUM_COLUMNS = ("adsh", "tag", "version", "ddate", "qtrs", "uom", "segments", "coreg", "value")
NUM_OPTIONAL = ("segments",)  # added to the sets in December 2024; older quarters lack it

TAG_COLUMNS = ("tag", "version", "custom", "abstract", "datatype", "iord", "crdr", "tlabel", "doc")
TAG_OPTIONAL: tuple[str, ...] = ()
PRE_COLUMNS = ("adsh", "report", "line", "stmt", "inpth", "rfile", "tag", "version", "plabel", "negating")
PRE_OPTIONAL = ("negating",)

ACCEPTED_TIME_ZONE = "America/New_York"
VALUE_TYPE = pl.Decimal(28, 4)


class ParseError(Exception):
    """The zip is malformed or breaks the format. The import adds the quarter's name."""


@dataclass(frozen=True)
class ParsedQuarter:
    filings: pl.DataFrame
    values: pl.DataFrame
    tag_definitions: pl.DataFrame
    presentation: pl.DataFrame

    def tables(self) -> dict[str, pl.DataFrame]:
        """Stored table name (without prefix) -> rows. The import writes every entry in the quarter's one commit."""
        return {"filings": self.filings, "reported_values": self.values,
                "tag_definitions": self.tag_definitions, "presentation": self.presentation}


def parse_quarter(payload: bytes) -> ParsedQuarter:
    # One file at a time, converted as soon as it is read, so a raw file's frame is freed before the next is read.
    try:
        with zipfile.ZipFile(io.BytesIO(payload)) as z:
            filings = _filings(_read(z, "sub.txt", SUB_COLUMNS, SUB_OPTIONAL))
            values = _values(_read(z, "num.txt", NUM_COLUMNS, NUM_OPTIONAL))
            tags = _tags(_read(z, "tag.txt", TAG_COLUMNS, TAG_OPTIONAL))
            presentation = _presentation(_read(z, "pre.txt", PRE_COLUMNS, PRE_OPTIONAL))
    except zipfile.BadZipFile as exc:
        raise ParseError(f"not a valid zip file: {exc}") from exc
    except pl.exceptions.PolarsError as exc:
        raise ParseError(f"unparseable data: {exc}") from exc
    return ParsedQuarter(filings, values, tags, presentation)


def _read(z: zipfile.ZipFile, name: str, required: tuple[str, ...], optional: tuple[str, ...]) -> pl.DataFrame:
    if name not in z.namelist():
        raise ParseError(f"{name} is missing from the zip")
    raw = z.read(name)
    try:
        # Quoting is on: real sets wrap a value that contains tab characters in `"` (2022Q4 num.txt `segments`).
        df = pl.read_csv(raw, separator="\t", quote_char='"', infer_schema=False, null_values=[""], encoding="utf8-lossy")
    except pl.exceptions.PolarsError as exc:
        raise ParseError(f"{name} could not be read: {exc}") from exc
    lines = raw.count(b"\n") - 1 + (0 if raw.endswith(b"\n") or not raw else 1)
    if df.height != lines:  # a stray quote swallowed line breaks: fail rather than silently merge rows
        raise ParseError(f"{name} has {lines} data lines but {df.height} rows were parsed (unbalanced quote?)")
    missing = [c for c in required if c not in df.columns and c not in optional]
    if missing:
        raise ParseError(f"{name} is missing required columns: {', '.join(missing)}")
    return df.with_columns(pl.lit(None, pl.String).alias(c) for c in optional if c not in df.columns).select(required)


def _require(df: pl.DataFrame, name: str, columns: tuple[str, ...]) -> None:
    for c in columns:
        if df[c].null_count():
            raise ParseError(f"{name} has {df[c].null_count()} rows with a blank {c}")


def _filings(sub: pl.DataFrame) -> pl.DataFrame:
    _require(sub, "sub.txt", ("adsh", "cik", "form", "filed", "accepted"))
    bad = sub.filter(~pl.col("cik").str.contains(r"^\d{1,10}$"))
    if bad.height:
        raise ParseError(f"sub.txt has a non-numeric cik: {bad['cik'][0]!r}")
    return sub.select(
        "adsh",
        pl.col("cik").str.zfill(10),
        "form",
        pl.col("fy").cast(pl.Int32).alias("fiscal_year"),
        pl.col("fp").alias("fiscal_period"),
        pl.col("period").str.to_date("%Y%m%d").alias("period_end"),
        pl.col("filed").str.to_date("%Y%m%d").alias("filing_date"),
        _accepted_utc(pl.col("accepted").str.to_datetime("%Y-%m-%d %H:%M:%S%.f"))
        .dt.cast_time_unit("us")
        .alias("accepted_at"),
        pl.col("prevrpt").cast(pl.Int8).cast(pl.Boolean).alias("prevrpt"),
        pl.col("detail").cast(pl.Int8).cast(pl.Boolean).alias("detail"),
    )


def _accepted_utc(local: pl.Expr) -> pl.Expr:
    """Eastern wall clock -> UTC. An ambiguous time (clocks go back) takes the earlier instant; a time that never existed
    (clocks go forward, 02:00-03:00) is shifted forward by the one-hour gap, so one odd timestamp cannot fail a quarter."""
    exact = local.dt.replace_time_zone(ACCEPTED_TIME_ZONE, ambiguous="earliest", non_existent="null")
    shifted = (local + pl.duration(hours=1)).dt.replace_time_zone(ACCEPTED_TIME_ZONE, ambiguous="earliest")
    return pl.coalesce(exact, shifted).dt.convert_time_zone("UTC")


def _values(num: pl.DataFrame) -> pl.DataFrame:
    _require(num, "num.txt", ("adsh", "tag", "version", "ddate", "qtrs", "uom"))
    return num.with_row_index("source_line", offset=1).select(
        "adsh",
        "tag",
        "version",
        (pl.col("version") == pl.col("adsh")).alias("custom"),  # SEC: a custom tag's version equals the accession number
        pl.col("ddate").str.to_date("%Y%m%d").alias("period_end"),
        pl.col("qtrs").cast(pl.Int32).alias("qtrs"),
        "uom",
        pl.col("segments").fill_null(""),
        pl.col("coreg").fill_null(""),
        pl.col("value").cast(VALUE_TYPE),
        pl.col("source_line").cast(pl.Int64),  # 1-based row in num.txt: the deterministic tiebreak for duplicate rows
    )


def _flag(column: str) -> pl.Expr:
    return pl.col(column).cast(pl.Int8).cast(pl.Boolean).alias(column)


def _tags(tag: pl.DataFrame) -> pl.DataFrame:
    _require(tag, "tag.txt", ("tag", "version", "custom", "abstract", "datatype", "iord"))
    return tag.select("tag", "version", _flag("custom"), _flag("abstract"), "datatype", "iord", "crdr", "tlabel", "doc")


def _presentation(pre: pl.DataFrame) -> pl.DataFrame:
    _require(pre, "pre.txt", ("adsh", "report", "line", "tag", "version"))  # stmt, inpth, rfile can be blank in real sets
    return pre.select(
        "adsh",
        pl.col("report").cast(pl.Int32),
        pl.col("line").cast(pl.Int32),
        "stmt",
        _flag("inpth"),
        "rfile",
        "tag",
        "version",
        "plabel",
        _flag("negating"),
    )
