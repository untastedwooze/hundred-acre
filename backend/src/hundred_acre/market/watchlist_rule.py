"""The Watchlist Rule (ADR-0007): a Security joins the Watchlist the first time its Liquidity Rank is within the top N.

A Liquidity Rank is a Security's position on one trading day by its trailing 20-trading-day average dollar volume
(VWAP x volume, Unadjusted), among Securities eligible for Intraday Bars. Ties at N all qualify. The rule reads Daily
Bars from the lake and the Trading Calendar; it makes no Massive Calls.
"""

import os
from datetime import date, datetime, timedelta, timezone

import polars as pl
from sqlalchemy import Engine, text

from hundred_acre.market.lake import Lake, read_bars
from hundred_acre.market.trading_calendar import read_trading_calendar

DEFAULT_TOP_N = 1000
WINDOW_DAYS = 20
SKIPPED_TYPES = ("warrant", "unit", "right")  # never ranked: they get no Intraday Bars in any job
_ENV = "MARKET_WATCHLIST_TOP_N"


def top_n_from_env() -> int:
    """The cutoff N (`MARKET_WATCHLIST_TOP_N`, default 1000)."""
    raw = os.environ.get(_ENV, "").strip()
    if not raw:
        return DEFAULT_TOP_N
    try:
        n = int(raw)
    except ValueError:
        n = 0
    if n < 1:
        raise ValueError(f"{_ENV} must be a whole number, at least 1; got {raw!r}")
    return n


def _eligible_ids(engine: Engine) -> list[int]:
    with engine.connect() as conn:
        return list(conn.execute(
            text("SELECT security_id FROM securities WHERE type IS NULL OR type <> ALL(:skipped)"),
            {"skipped": list(SKIPPED_TYPES)},
        ).scalars())


def _rank_days(engine: Engine, lake: Lake, first: date, last: date) -> pl.DataFrame:
    """Liquidity Ranks on every trading day in [first, last]: trading_date, security_id, avg_dollar_volume, liquidity_rank.

    One rolling window over the whole range. A Security has a rank on a day only with a Daily Bar on each of the 20
    trading days ending then (ties share the lower rank).
    """
    calendar = read_trading_calendar(engine, first - timedelta(days=60), last)["trading_date"].to_list()
    days = [d for d in calendar if d >= first]
    empty = pl.DataFrame(schema={
        "trading_date": pl.Date, "security_id": pl.Int64, "avg_dollar_volume": pl.Float64, "liquidity_rank": pl.UInt32,
    })
    if not days:
        return empty
    start = calendar[max(0, calendar.index(days[0]) - (WINDOW_DAYS - 1))]
    position = pl.DataFrame({"trading_date": [d for d in calendar if d >= start]}).with_row_index("day_no")
    bars = read_bars(lake, _eligible_ids(engine), start, last, columns=["security_id", "trading_date", "vwap", "volume"])
    if not bars.height:
        return empty
    return (
        bars.drop_nulls(["vwap", "volume"])
        .join(position, on="trading_date")
        .with_columns((pl.col("vwap") * pl.col("volume")).alias("dollars"))
        .sort("security_id", "day_no")
        .rolling("day_no", period=f"{WINDOW_DAYS}i", group_by="security_id")
        .agg(pl.col("dollars").mean().alias("avg_dollar_volume"), pl.len().alias("n_days"))
        .filter(pl.col("n_days") == WINDOW_DAYS)
        .join(position, on="day_no")
        .filter(pl.col("trading_date") >= first)
        .with_columns(pl.col("avg_dollar_volume").rank("min", descending=True).over("trading_date").alias("liquidity_rank"))
        .select("trading_date", "security_id", "avg_dollar_volume", "liquidity_rank")
        .sort("trading_date", "liquidity_rank", "security_id")
    )


def apply_watchlist_rule(
    engine: Engine, lake: Lake, as_of: date, history_limit: date, *, top_n: int | None = None
) -> list[int]:
    """Ranks the trading days not yet evaluated, up to `as_of`; adds every Security within the top N that is not on the
    Watchlist yet, with the first day it qualified. Returns the ones added.

    The first run, and any run with a larger N than the one last evaluated, ranks every day from `history_limit`
    (ADR-0007). The stored N is the highest evaluated, so lowering N for a night and restoring it looks back only once.
    Otherwise only the days after the last one evaluated are ranked. Returns [] when `as_of` is covered.
    """
    n = top_n_from_env() if top_n is None else top_n
    with engine.connect() as conn:
        state = conn.execute(text("SELECT top_n, last_evaluated_day FROM watchlist_rule_state")).one_or_none()
    first = history_limit if state is None or n > state.top_n else state.last_evaluated_day + timedelta(days=1)
    if first > as_of:
        return []
    ranks = _rank_days(engine, lake, first, as_of).filter(pl.col("liquidity_rank") <= n)
    ranks = ranks.group_by("security_id", maintain_order=True).first()  # sorted by day: the first qualifying day
    with engine.connect() as conn:  # an Exclusion is never overridden by the rule
        excluded = set(conn.execute(text("SELECT security_id FROM watchlist_exclusions")).scalars())
    ranks = ranks.filter(~pl.col("security_id").is_in(excluded))
    added_at = datetime.now(timezone.utc)
    added = []
    with engine.begin() as conn:
        for security_id, qualified_on, dollars, rank in ranks.select(
            "security_id", "trading_date", "avg_dollar_volume", "liquidity_rank"
        ).rows():
            inserted = conn.execute(
                text(
                    "INSERT INTO watchlist (security_id, added_at, added_by, qualified_on, liquidity_rank, avg_dollar_volume) "
                    "VALUES (:s, :t, 'rule', :d, :r, :v) ON CONFLICT DO NOTHING RETURNING security_id"
                ),
                {"s": security_id, "t": added_at, "d": qualified_on, "r": rank, "v": dollars},
            ).scalar()
            if inserted is not None:
                added.append(security_id)
        conn.execute(
            text(
                "INSERT INTO watchlist_rule_state (top_n, last_evaluated_day) VALUES (:n, :d) "
                "ON CONFLICT (singleton) DO UPDATE SET top_n = :n, last_evaluated_day = :d"
            ),
            {"n": max(n, state.top_n) if state else n, "d": max(as_of, state.last_evaluated_day) if state else as_of},
        )
    return added
