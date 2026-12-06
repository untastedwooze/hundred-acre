"""`market fundamentals ...` commands (#130). Needs no Massive access: they never touch the Request Engine.

`status` arrives with #133.
"""

import argparse
import sys

from hundred_acre.market.fundamentals import (
    FundamentalsError, FundamentalsSource, SecFundamentalsSource, import_fundamentals,
)
from hundred_acre.market.lake import Lake


def add_parser(sub) -> None:
    """Register `fundamentals` on the `market` command's subparsers."""
    fundamentals = sub.add_parser("fundamentals", help="SEC EDGAR fundamentals (Financial Statement Data Sets)")
    fsub = fundamentals.add_subparsers(dest="fundamentals_command", required=True)
    fsub.add_parser("import", help="import every published quarterly data set not yet imported (the first run is the backfill)")


def run(args: argparse.Namespace, lake: Lake, source: FundamentalsSource | None = None) -> int:
    return _import(lake, source)


def _import(lake: Lake, source: FundamentalsSource | None) -> int:
    try:
        imported = import_fundamentals(lake, source or SecFundamentalsSource())
    except FundamentalsError as exc:
        _print_imported(exc.imported)
        print(f"market: fundamentals import failed: {exc}", file=sys.stderr)
        return 1
    if not imported:
        print("nothing to import: every published quarter is already imported")
    _print_imported(imported)
    return 0


def _print_imported(imported) -> None:
    for r in imported:
        print(f"{r.quarter}: {r.filings} filings, {r.reported_values} reported values")
