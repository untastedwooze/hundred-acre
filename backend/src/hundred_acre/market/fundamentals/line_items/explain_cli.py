"""`market fundamentals line-items explain <ticker|CIK> --rule-version v [--as-of D]` (#144). Needs no Massive or SEC access."""

import argparse
import sys
from pathlib import Path
from datetime import UTC, date, datetime

from sqlalchemy import Engine

from hundred_acre.market.fundamentals.line_items.errors import LineItemError
from hundred_acre.market.fundamentals.line_items.explain import explain_line_items, resolve_cik
from hundred_acre.market.lake import Lake
from hundred_acre.market.trading_calendar import latest_closed_trading_day


def add_parser(sub) -> None:
    p = sub.add_parser("explain", help="show why each Line Item has its value: the chosen tag and Filing, and the candidates that lost")
    p.add_argument("issuer", metavar="ticker|CIK", help="a ticker or an Issuer's CIK")
    p.add_argument("--rule-version", required=True, help="a built Rule Version, such as v1")
    p.add_argument("--as-of", type=date.fromisoformat, default=None, help="a trading day (default: the latest trading day)")
    p.add_argument("--rules", default=None, help="the directory of Rule Version files (default: the repository's line_items/rule_versions directory)")


def run(args: argparse.Namespace, engine: Engine, lake: Lake, clock) -> int:
    try:
        as_of = args.as_of or latest_closed_trading_day(engine, datetime.fromtimestamp(clock(), UTC))
        cik = resolve_cik(engine, args.issuer, as_of)
        kwargs = {"rules": Path(args.rules)} if args.rules else {}
        df = explain_line_items(lake, engine, cik, args.rule_version, as_of, **kwargs)
    except (LineItemError, ValueError) as exc:
        print(f"market: line-items explain failed: {exc}", file=sys.stderr)
        return 1
    print(f"CIK {cik}, Rule Version {args.rule_version}, as of {as_of}")
    if not df.height:
        print("no Line Items known on that day")
    for r in df.iter_rows(named=True):
        if r["role"] == "chosen":
            print(f"{r['line_item']} period end {r['period_end']} ({_duration(r['qtrs'])}): {r['value']} from {r['tag']}")
            print(f"  filing {r['adsh']} ({r['form']}, accepted {r['accepted_at'].isoformat()})")
        else:
            print(f"  {r['role']} {r['tag']} = {r['value']}: {r['reason']}")
    return 0


def _duration(qtrs: int) -> str:
    return "instant" if qtrs == 0 else f"{qtrs} quarter{'s' if qtrs != 1 else ''}"
