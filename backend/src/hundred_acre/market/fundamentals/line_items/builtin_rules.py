"""Built-in Line Item rules (#142): a Rule Version names one in place of a plain `tags` list (`builtin: <name>`).

Each rule is an INSERT into `lake.line_items_values` run for the pending quarters. It takes the Rule Version name twice as
parameters and reads the registered `pending_quarters` and `line_item_forms` tables, like the tag-list rule in build.py.
"""

from hundred_acre.market.fundamentals.line_items.units import UNITS

SHARES_OUTSTANDING_TAG = "CommonStockSharesOutstanding"
SHARES_UNIT = UNITS["shares"]

# Within a Filing, per period end and duration: the consolidated value when there is one, otherwise the sum of the values
# whose only qualifier is a ClassOfStock member (one per distinct member).
_SHARES_OUTSTANDING = f"""
INSERT INTO lake.line_items_values
WITH base AS (
    SELECT v.adsh, v.period_end, v.qtrs, v.value, v.tag, v.source_line, trim(rtrim(trim(COALESCE(v.segments, '')), ';')) AS segments
    FROM lake.fundamentals_reported_values v
    JOIN lake.fundamentals_filings f ON f.adsh = v.adsh
    WHERE f.quarter IN (SELECT quarter FROM pending_quarters)
      AND f.form IN (SELECT form FROM line_item_forms)
      AND v.tag = '{SHARES_OUTSTANDING_TAG}' AND v.uom = '{SHARES_UNIT}' AND NOT v.custom
      AND COALESCE(v.coreg, '') = ''
), consolidated AS (
    SELECT * FROM (
        SELECT *, row_number() OVER (PARTITION BY adsh, period_end, qtrs ORDER BY source_line ASC NULLS LAST, value DESC) AS pick
        FROM base WHERE segments = ''
    ) WHERE pick = 1
), per_class AS (
    SELECT adsh, period_end, qtrs, sum(value) AS value, any_value(tag) AS tag FROM (
        SELECT *, row_number() OVER (PARTITION BY adsh, period_end, qtrs, segments ORDER BY source_line ASC NULLS LAST, value DESC) AS pick
        FROM base WHERE regexp_matches(segments, '^ClassOfStock=[^=;]+$')
    ) WHERE pick = 1 GROUP BY adsh, period_end, qtrs
)
SELECT ?, adsh, 'shares_outstanding', period_end, qtrs, value, tag FROM consolidated
UNION ALL
SELECT ?, p.adsh, 'shares_outstanding', p.period_end, p.qtrs, p.value, p.tag FROM per_class p
WHERE NOT EXISTS (SELECT 1 FROM consolidated c WHERE (c.adsh, c.period_end, c.qtrs) = (p.adsh, p.period_end, p.qtrs))
"""

BUILTIN_RULES = {"shares_outstanding": _SHARES_OUTSTANDING}  # name -> SQL
