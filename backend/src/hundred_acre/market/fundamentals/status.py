"""Fundamentals status (#133): what is imported, what SEC has published that is not, and what is still awaited.

SEC publishes a quarter's data set only after the calendar quarter ends, and the source treats an unpublished quarter
as simply absent. So the quarter we expect to be latest is derived from `today` (injected, so tests need no real clock):
the most recently ended calendar quarter. If SEC has not published it (nor anything imported covers it), it is reported
as not yet published, which is normal and not an error.
"""

from dataclasses import dataclass
from datetime import date

from hundred_acre.market.fundamentals.importer import FIRST_QUARTER, ImportedQuarter, imported_quarters
from hundred_acre.market.fundamentals.source import FundamentalsSource, Quarter
from hundred_acre.market.lake import Lake


@dataclass(frozen=True)
class FundamentalsStatus:
    imported: list[ImportedQuarter]  # oldest first
    missing: list[Quarter]  # published by SEC, not imported yet, oldest first
    not_yet_published: list[Quarter]  # expected by `today` but absent from SEC's listing (normally just the latest)


def latest_ended_quarter(today: date) -> Quarter:
    """The most recently ended calendar quarter: the latest SEC could have published on `today`."""
    current = Quarter(today.year, (today.month - 1) // 3 + 1)
    return Quarter(current.year - 1, 4) if current.number == 1 else Quarter(current.year, current.number - 1)


def fundamentals_status(lake: Lake, source: FundamentalsSource, today: date) -> FundamentalsStatus:
    imported = imported_quarters(lake)
    done = {r.quarter for r in imported}
    published = [q for q in source.published_quarters() if q >= FIRST_QUARTER]
    expected = latest_ended_quarter(today)
    awaited = [expected] if expected >= FIRST_QUARTER and expected not in set(published) | done else []
    return FundamentalsStatus(imported, [q for q in published if q not in done], awaited)
