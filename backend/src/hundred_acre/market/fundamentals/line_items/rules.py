"""Rule Version files (#139, ADR-0011): one declarative YAML file per Rule Version, named by its version (`v1.yaml`).

```yaml
line_items:
  total_assets:
    tags: [Assets, AssetsNet]   # ordered candidates: the first present in a Filing wins
```

A file is never edited once named. Its SHA-256 is stored with the built Line Items (#140 refuses a changed file).
Unknown keys are refused, so a later field (statement filter, unit, duration kind: #141) cannot be silently ignored by an
older build. Extend `LineItemRule` and `_parse_line_item` together when adding one.
"""

import hashlib
from dataclasses import dataclass
from pathlib import Path

import yaml

from hundred_acre.market.fundamentals.line_items.builtin_rules import BUILTIN_RULES
from hundred_acre.market.fundamentals.line_items.errors import LineItemError

RULE_FILE_SUFFIXES = (".yaml", ".yml")


@dataclass(frozen=True)
class LineItemRule:
    name: str
    tags: tuple[str, ...]  # ordered candidates, best first (empty for a built-in rule)
    builtin: str | None = None  # name of a built-in rule (builtin_rules.py) used in place of `tags`


@dataclass(frozen=True)
class RuleVersion:
    name: str
    file_hash: str
    rules: tuple[LineItemRule, ...]


def load_rule_versions(directory: Path) -> list[RuleVersion]:
    """Every Rule Version file in `directory`, by name. Raises LineItemError naming a missing directory or malformed file."""
    directory = Path(directory)
    if not directory.is_dir():
        raise LineItemError(f"rules directory {directory} does not exist")
    files = sorted(p for p in directory.iterdir() if p.is_file() and p.suffix in RULE_FILE_SUFFIXES)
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
        return LineItemRule(str(item), (), spec["builtin"])
    if not isinstance(spec, dict) or set(spec) != {"tags"}:
        raise LineItemError(f"{where}: expected a mapping with only `tags` (or only `builtin`)")
    tags = spec["tags"]
    if not isinstance(tags, list) or not tags or not all(isinstance(t, str) and t for t in tags) or len(set(tags)) != len(tags):
        raise LineItemError(f"{where}: `tags` must be a non-empty list of distinct tag names")
    return LineItemRule(str(item), tuple(tags))
