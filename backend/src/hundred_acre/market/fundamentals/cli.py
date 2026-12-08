"""`market fundamentals ...` commands (#130, #133). Needs no Massive access: they never touch the Request Engine."""

import argparse
import sys
import time

from sqlalchemy import Engine

from hundred_acre.market.fundamentals import (
    FundamentalsError, FundamentalsSource, SecFundamentalsSource, import_fundamentals,
)
from hundred_acre.market.fundamentals.line_items import explain_cli
from hundred_acre.market.fundamentals.status import fundamentals_status
from hundred_acre.market.history_limit import utc_today
from hundred_acre.market.lake import Lake


def add_parser(sub) -> None:
    """Register `fundamentals` on the `market` command's subparsers."""
    fundamentals = sub.add_parser("fundamentals", help="SEC EDGAR fundamentals (Financial Statement Data Sets)")
    fsub = fundamentals.add_subparsers(dest="fundamentals_command", required=True)
    fsub.add_parser("import", help="import every published quarterly data set not yet imported (the first run is the backfill)")
    fsub.add_parser("status", help="list imported quarters, published quarters not yet imported, and a latest quarter not yet published")
    line_items = fsub.add_parser("line-items", help="Line Items built from Reported Values under a Rule Version")
    lsub = line_items.add_subparsers(dest="line_items_command", required=True)
    explain_cli.add_parser(lsub)


def run(args: argparse.Namespace, engine: Engine, lake: Lake, source: FundamentalsSource | None = None, clock=time.time) -> int:
    if args.fundamentals_command == "line-items":
        return _line_items(args, engine, lake, clock)
    if args.fundamentals_command == "status":
        return _status(lake, source, clock)
    return _import(engine, lake, source)


def _line_items(args: argparse.Namespace, engine: Engine, lake: Lake, clock) -> int:
    if args.line_items_command == "explain":
        return explain_cli.run(args, engine, lake, clock)
    raise AssertionError(args.line_items_command)


def _status(lake: Lake, source: FundamentalsSource | None, clock) -> int:
    try:
        status = fundamentals_status(lake, source or SecFundamentalsSource(), utc_today(clock()))
    except FundamentalsError as exc:
        print(f"market: fundamentals status failed: {exc}", file=sys.stderr)
        return 1
    if not status.imported:
        print("no quarters imported yet")
    for r in status.imported:
        print(
            f"{r.quarter}: sha256 {r.sha256}, {r.size_bytes} bytes, {r.filings} filings, "
            f"{r.reported_values} reported values, {r.tag_definitions} tag definitions, {r.presentation} presentation lines, imported {r.imported_at.isoformat()}"
        )
    if status.missing:
        print("not imported yet: " + ", ".join(map(str, status.missing)))
    for q in status.not_yet_published:
        print(f"{q}: not yet published")
    return 0


def _import(engine: Engine, lake: Lake, source: FundamentalsSource | None) -> int:
    try:
        imported = import_fundamentals(lake, source or SecFundamentalsSource(), engine=engine)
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
