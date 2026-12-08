"""Line Items in DuckLake (#139, ADR-0002/0011): one row per Rule Version, Filing, Line Item, period end and duration.

Tables: `line_items_values` and `line_items_rule_versions` (name, file hash, build-logic version, first/last built, last
imported quarter included). Both are written for a Rule Version in one commit, so a version is fully there or not at all.
"""

_DDL = (
    """CREATE TABLE IF NOT EXISTS lake.line_items_values (
        rule_version VARCHAR, adsh VARCHAR, line_item VARCHAR, period_end DATE, qtrs INTEGER, value DECIMAL(28, 4), tag VARCHAR
    )""",
    """CREATE TABLE IF NOT EXISTS lake.line_items_rule_versions (
        name VARCHAR, file_hash VARCHAR, build_logic_version INTEGER, first_built_at TIMESTAMPTZ, last_built_at TIMESTAMPTZ,
        last_quarter VARCHAR
    )""",
)


def ensure_tables(con) -> None:
    """Create the Line Item tables if absent (idempotent). Reads call it too, so they work on an empty lake."""
    for ddl in _DDL:
        con.execute(ddl)
