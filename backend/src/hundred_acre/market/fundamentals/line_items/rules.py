"""Rule Version files (#139, ADR-0011): one declarative YAML file per Rule Version, named by its version (`v1.yaml`).

```yaml
line_items:
  total_assets:
    tags: [Assets, AssetsNet]   # ordered candidates: the first present in a Filing wins
    statement: balance_sheet    # optional: the tag must be shown on this statement in the Filing's presentation
    unit: usd                   # optional, default usd: `usd` or `shares`; rows in other units are ignored
    duration: instant           # optional: `instant` (zero-duration values only) or `flow` (reported durations kept apart)
```

A file is never edited once named. Its SHA-256 is stored with the built Line Items (#140 refuses a changed file).
Unknown keys and unknown statement, unit or duration values are refused (#141). Extend `LineItemRule`, `_OPTIONAL_FIELDS`
and `_parse_line_item` together when adding a field.
"""

import hashlib
from dataclasses import dataclass
from pathlib import Path

import yaml

from hundred_acre.market.fundamentals.line_items.builtin_rules import BUILTIN_RULES
from hundred_acre.market.fundamentals.line_items.errors import LineItemError
from hundred_acre.market.fundamentals.line_items.units import UNITS

RULE_FILE_SUFFIXES = (".yaml", ".yml")

# Rule vocabulary -> what the stored data uses: SEC `stmt` codes (pre.txt), SEC `uom` values (num.txt), duration kinds.
STATEMENTS = {"balance_sheet": "BS", "income_statement": "IS", "comprehensive_income": "CI", "cash_flow": "CF", "equity": "EQ"}
DURATIONS = ("instant", "flow")
DEFAULT_UNIT = "usd"
_OPTIONAL_FIELDS = {"statement": STATEMENTS, "unit": UNITS, "duration": DURATIONS}


@dataclass(frozen=True)
class LineItemRule:
    name: str
    tags: tuple[str, ...]  # ordered candidates, best first
    statement: str | None = None  # a STATEMENTS key; None = no presentation filter
    unit: str = DEFAULT_UNIT  # a UNITS key
    duration: str | None = None  # "instant" (qtrs = 0) or "flow" (qtrs > 0); None = any
    builtin: str | None = None  # name of a built-in rule (builtin_rules.py) used in place of `tags`


@dataclass(frozen=True)
class RuleVersion:
    name: str
    file_hash: str
    rules: tuple[LineItemRule, ...]


# The repo's Rule Version files (v1.yaml, v2.yaml, ...), never edited once named; the CLI and weekly job build this directory.
RULES_DIR = Path(__file__).parent / "rule_versions"


def load_rule_versions(directory: Path) -> list[RuleVersion]:
    """Every Rule Version file in `directory`, by name. Raises LineItemError naming a missing directory or malformed file."""
    directory = Path(directory)
    if not directory.is_dir():
        raise LineItemError(f"rules directory {directory} does not exist")
    files = sorted(p for p in directory.iterdir() if p.is_file() and p.suffix in RULE_FILE_SUFFIXES)
    names: dict[str, str] = {}
    for path in files:
        if path.stem in names:
            raise LineItemError(f"Rule Version {path.stem}: more than one file ({names[path.stem]} and {path.name}) names this version")
        names[path.stem] = path.name
    return [_load(path) for path in files]


def _load(path: Path) -> RuleVersion:
    name = path.stem
    payload = path.read_bytes()
    try:
        document = yaml.safe_load(payload)
    except yaml.YAMLError as exc:
        raise LineItemError(f"Rule Version {name}: {path.name} is not valid YAML: {exc}") from exc
    if not isinstance(document, dict) or set(document) != {"line_items"} or not isinstance(document["line_items"], dict):
        raise LineItemError(f"Rule Version {name}: {path.name} must hold exactly one top-level `line_items` mapping")
    rules = tuple(_parse_line_item(name, item, spec) for item, spec in document["line_items"].items())
    return RuleVersion(name, hashlib.sha256(payload).hexdigest(), rules)


def _parse_line_item(version: str, item: object, spec: object) -> LineItemRule:
    where = f"Rule Version {version}, Line Item {item}"
    if isinstance(spec, dict) and set(spec) == {"builtin"}:
        if spec["builtin"] not in BUILTIN_RULES:
            raise LineItemError(f"{where}: unknown built-in rule {spec['builtin']!r}")
        return LineItemRule(str(item), (), builtin=spec["builtin"])
    if not isinstance(spec, dict) or "tags" not in spec or not set(spec) <= {"tags", *_OPTIONAL_FIELDS}:
        raise LineItemError(f"{where}: expected a mapping with `tags` and optionally {', '.join(f'`{f}`' for f in _OPTIONAL_FIELDS)}")
    for field, allowed in _OPTIONAL_FIELDS.items():
        if field in spec and spec[field] not in allowed:
            raise LineItemError(f"{where}: unknown {field} {spec[field]!r}; expected one of {', '.join(allowed)}")
    tags = spec["tags"]
    if not isinstance(tags, list) or not tags or not all(isinstance(t, str) and t for t in tags) or len(set(tags)) != len(tags):
        raise LineItemError(f"{where}: `tags` must be a non-empty list of distinct tag names")
    return LineItemRule(str(item), tuple(tags), **{f: spec[f] for f in _OPTIONAL_FIELDS if f in spec})
