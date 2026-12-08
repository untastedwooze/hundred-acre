"""Line Items from Reported Values (#138/#139, ADR-0011): named accounting quantities, stored per Rule Version.

Public interface:
- build_line_items(lake, rules): build (or extend) every Rule Version file in the `rules` directory, one commit each (build.py)
- rebuild_line_items(lake, rules, rule_version): drop one Rule Version's Line Items and build it again from scratch (#140)
- read_line_items(lake, engine, ciks, line_items, as_of, rule_version): the winning Line Item per key as known on a trading day (read.py)
- explain_line_items(lake, engine, cik, rule_version, as_of, rules=): why each Line Item has its value: the chosen tag and Filing, and the losing candidates with reasons (explain.py, #144)
- LineItemError: a malformed Rule Version file, an unbuilt Rule Version, or a failed build
"""

from hundred_acre.market.fundamentals.line_items.build import build_line_items, rebuild_line_items
from hundred_acre.market.fundamentals.line_items.errors import LineItemError
from hundred_acre.market.fundamentals.line_items.explain import explain_line_items
from hundred_acre.market.fundamentals.line_items.read import read_line_items

__all__ = ["LineItemError", "explain_line_items", "build_line_items", "rebuild_line_items", "read_line_items"]
