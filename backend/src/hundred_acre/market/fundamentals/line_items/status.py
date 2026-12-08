"""Line Items status (#145): Rule Version build records, coverage per Line Item and fiscal year, accounting-identity breaks.

Coverage counts only 10-K Filings by Issuers in the Universe (the Issuers table). A Filing has a value for a Line Item
when the Rule Version stored one for the Filing's own period end. The identity check is total assets against total
liabilities + stockholders' equity (+ noncontrolling interest, the `MinorityInterest` Reported Value, when the Filing
reports it), at the Filing's own period end, relative to total assets.
"""

from dataclasses import dataclass
from datetime import datetime
from decimal import Decimal

import polars as pl
from sqlalchemy import Engine, text

from hundred_acre.market.fundamentals.importer import ensure_tables as ensure_fundamentals_tables, imported_quarters
from hundred_acre.market.fundamentals.line_items.errors import LineItemError
from hundred_acre.market.fundamentals.line_items.store import ensure_tables
from hundred_acre.market.fundamentals.source import Quarter
from hundred_acre.market.lake import Lake

IDENTITY_TOLERANCE = 0.01  # relative to total assets
# Line Items whose value is dated at the cover page (after the fiscal period end), so coverage accepts a later period end.
COVER_PAGE_LINE_ITEMS = ("shares_outstanding",)


@dataclass(frozen=True)
class RuleVersionRecord:
    name: str
    first_built_at: datetime
    last_built_at: datetime
    last_quarter: Quarter | None
    behind: bool  # not extended to the latest imported quarter


@dataclass(frozen=True)
class CoverageRow:
    line_item: str
    fiscal_year: int
    filings: int
    with_value: int

    @property
    def share(self) -> float:
        return self.with_value / self.filings


@dataclass(frozen=True)
class IdentityBreak:
    adsh: str
    cik: str
    fiscal_year: int
    period_end: object
    total_assets: Decimal
    total_liabilities: Decimal
    stockholders_equity: Decimal
    noncontrolling_interest: Decimal | None


@dataclass(frozen=True)
class LineItemStatus:
    rule_version: str
    rule_versions: list[RuleVersionRecord]
    coverage: list[CoverageRow]
    identity_tolerance: float
    identity_breaks: list[IdentityBreak]


def line_item_status(lake: Lake, engine: Engine, rule_version: str) -> LineItemStatus:
    """Report on every Rule Version's build and on `rule_version`'s coverage and identity breaks.

    Raises LineItemError when `rule_version` has not been built. Line Items with no stored value at all do not appear.
    """
    with engine.connect() as conn:
        universe = [r for r in conn.execute(text("SELECT cik FROM issuers")).scalars()]
    latest = max((r.quarter for r in imported_quarters(lake)), default=None)
    with lake.connect() as con:
        ensure_fundamentals_tables(con)
        ensure_tables(con)
        records = con.sql(
            "SELECT name, first_built_at, last_built_at, last_quarter FROM lake.line_items_rule_versions ORDER BY name"
        ).pl().rows()
        if rule_version not in {r[0] for r in records}:
            raise LineItemError(f"Rule Version {rule_version} has not been built")
        con.register("universe", pl.DataFrame({"cik": universe}, schema={"cik": pl.String}).to_arrow())
        coverage = con.execute(_COVERAGE, [rule_version, rule_version, list(COVER_PAGE_LINE_ITEMS)]).fetchall()
        breaks = con.execute(_BREAKS, [rule_version, IDENTITY_TOLERANCE]).fetchall()
    versions = []
    for name, first, last, quarter in records:
        last_quarter = Quarter.parse(quarter) if quarter else None
        versions.append(RuleVersionRecord(name, first, last, last_quarter, latest is not None and (last_quarter is None or last_quarter < latest)))
    return LineItemStatus(rule_version, versions, [CoverageRow(*r) for r in coverage], IDENTITY_TOLERANCE, [IdentityBreak(*r) for r in breaks])


_UNIVERSE_10K = "SELECT adsh, cik, fiscal_year, period_end FROM lake.fundamentals_filings WHERE form = '10-K' AND cik IN (SELECT cik FROM universe)"

_COVERAGE = f"""
WITH filings AS ({_UNIVERSE_10K}),
items AS (SELECT DISTINCT line_item FROM lake.line_items_values WHERE rule_version = ?)
SELECT i.line_item, f.fiscal_year, count(*) AS filings,
       count(*) FILTER (WHERE EXISTS (
           SELECT 1 FROM lake.line_items_values l
           WHERE l.rule_version = ? AND l.adsh = f.adsh AND l.line_item = i.line_item AND (l.period_end = f.period_end OR (list_contains(?, l.line_item) AND l.period_end >= f.period_end)))) AS with_value
FROM filings f CROSS JOIN items i
WHERE f.fiscal_year IS NOT NULL
GROUP BY i.line_item, f.fiscal_year
ORDER BY i.line_item, f.fiscal_year
"""

# The same winner read.py picks: per Issuer, Line Item, period end and duration, the latest-accepted Filing. A superseded
# Filing's values are not checked. `equity_tag` says whether the chosen equity already includes noncontrolling interest.
_BREAKS = f"""
WITH filings AS ({_UNIVERSE_10K}),
winners AS (
    SELECT * FROM (
        SELECT l.*, f2.cik AS win_cik,
               row_number() OVER (PARTITION BY f2.cik, l.line_item, l.period_end, l.qtrs ORDER BY f2.accepted_at DESC, f2.adsh DESC) AS rank
        FROM lake.line_items_values l JOIN lake.fundamentals_filings f2 ON f2.adsh = l.adsh
        WHERE l.rule_version = ? AND l.qtrs = 0 AND l.line_item IN ('total_assets', 'total_liabilities', 'stockholders_equity')
    ) WHERE rank = 1
),
picked AS (
    SELECT f.adsh, f.cik, f.fiscal_year, f.period_end,
           max(w.value) FILTER (WHERE w.line_item = 'total_assets') AS assets,
           max(w.value) FILTER (WHERE w.line_item = 'total_liabilities') AS liabilities,
           max(w.value) FILTER (WHERE w.line_item = 'stockholders_equity') AS equity,
           max(w.tag) FILTER (WHERE w.line_item = 'stockholders_equity') AS equity_tag
    FROM filings f JOIN winners w ON w.adsh = f.adsh AND w.period_end = f.period_end
    GROUP BY f.adsh, f.cik, f.fiscal_year, f.period_end
),
with_nci AS (
    SELECT p.*, (SELECT max(v.value) FROM lake.fundamentals_reported_values v
                 WHERE v.adsh = p.adsh AND v.tag = 'MinorityInterest' AND NOT v.custom AND v.uom = 'USD' AND v.qtrs = 0
                   AND v.period_end = p.period_end AND COALESCE(v.segments, '') = '' AND COALESCE(v.coreg, '') = ''
                   AND p.equity_tag NOT LIKE '%IncludingPortionAttributableToNoncontrollingInterest%') AS nci
    FROM picked p WHERE assets IS NOT NULL AND liabilities IS NOT NULL AND equity IS NOT NULL
)
SELECT adsh, cik, fiscal_year, period_end, assets, liabilities, equity, nci FROM with_nci
WHERE abs(assets - (liabilities + equity + COALESCE(nci, 0))) > ? * abs(assets)
ORDER BY cik, period_end, adsh
"""


def format_status(status: LineItemStatus) -> str:
    """The report `market fundamentals line-items status` prints."""
    out = ["Rule Versions:"]
    for r in status.rule_versions:
        through = str(r.last_quarter) if r.last_quarter else "no quarter"
        out.append(f"  {r.name}: first built {r.first_built_at.isoformat()}, last built {r.last_built_at.isoformat()}, "
                   f"through {through}{', BEHIND the latest imported quarter' if r.behind else ''}")
    out.append(f"Coverage for {status.rule_version} (10-K Filings by Issuers in the Universe with a value):")
    for c in status.coverage:
        out.append(f"  {c.line_item} {c.fiscal_year}: {c.with_value}/{c.filings} ({c.share:.1%})")
    out.append(f"Accounting identity breaks for {status.rule_version} "
               f"(total assets vs liabilities + equity + noncontrolling interest, relative tolerance {status.identity_tolerance}):")
    if not status.identity_breaks:
        out.append("  none")
    for b in status.identity_breaks:
        nci = f", noncontrolling interest {b.noncontrolling_interest}" if b.noncontrolling_interest is not None else ""
        out.append(f"  {b.adsh} (CIK {b.cik}, FY{b.fiscal_year}, period end {b.period_end}): total assets {b.total_assets}, "
                   f"total liabilities {b.total_liabilities}, stockholders' equity {b.stockholders_equity}{nci}")
    return "\n".join(out)
