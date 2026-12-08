"""Fundamentals: SEC EDGAR's quarterly Financial Statement Data Sets, stored as filed (#40, ADR-0010).

Public interface:
- import_fundamentals(lake, source, engine=, max_quarters=): import every published quarter not yet recorded, one commit each, under an advisory lock (see importer.py)
- imported_quarters(lake): the imported-quarters record (SHA-256, size, counts, import time)
- read_filings(lake) / read_filed_values(lake): everything stored, as filed, ignoring Known From
- read_tag_definitions(lake) / read_presentation(lake): the tag definitions and statement presentation as filed (#132)
- read_reported_values(lake, engine, ciks, tags, as_of): the winning Reported Value per key as known on a trading day
- line_items subpackage (#139): build_line_items / read_line_items, Line Items stored per Rule Version (ADR-0011)
- FundamentalsSource, SecFundamentalsSource, FakeFundamentalsSource, Quarter, FundamentalsError
"""

from hundred_acre.market.fundamentals.importer import (
    FIRST_QUARTER, ImportedQuarter, import_fundamentals, imported_quarters, read_filed_values, read_filings,
    read_presentation, read_tag_definitions,
)
from hundred_acre.market.fundamentals.point_in_time import read_reported_values
from hundred_acre.market.fundamentals.source import (
    USER_AGENT_ENV, FakeFundamentalsSource, FundamentalsError, FundamentalsSource, Quarter, SecFundamentalsSource,
    sec_user_agent,
)

from hundred_acre.market.fundamentals.status import FundamentalsStatus, fundamentals_status

__all__ = [
    "FundamentalsStatus", "fundamentals_status",
    "FIRST_QUARTER", "USER_AGENT_ENV", "FakeFundamentalsSource", "FundamentalsError", "FundamentalsSource",
    "ImportedQuarter", "Quarter", "SecFundamentalsSource", "import_fundamentals", "imported_quarters",
    "read_filed_values", "read_filings", "read_presentation", "read_reported_values", "read_tag_definitions",
    "sec_user_agent",
]
