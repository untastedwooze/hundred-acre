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


def liquidity_ranks(engine: Engine, lake: Lake, day: date) -> pl.DataFrame:
    """Liquidity Ranks on `day`: security_id, avg_dollar_volume, liquidity_rank (ties share the lower rank).

    A Security has a rank only with a Daily Bar on each of the 20 trading days ending at `day`.
    """
    calendar = read_trading_calendar(engine, day - timedelta(days=60), day)["trading_date"].to_list()
    window = calendar[-WINDOW_DAYS:]
    empty = pl.DataFrame(schema={"security_id": pl.Int64, "avg_dollar_volume": pl.Float64, "liquidity_rank": pl.UInt32})
    if len(window) < WINDOW_DAYS or window[-1] != day:
        return empty
    bars = read_bars(lake, _eligible_ids(engine), window[0], day, columns=["security_id", "trading_date", "vwap", "volume"])
    return (
        bars.drop_nulls(["vwap", "volume"])
        .group_by("security_id")
        .agg((pl.col("vwap") * pl.col("volume")).mean().alias("avg_dollar_volume"), pl.len().alias("days"))
        .filter(pl.col("days") == WINDOW_DAYS)
        .with_columns(pl.col("avg_dollar_volume").rank("min", descending=True).alias("liquidity_rank"))
        .select("security_id", "avg_dollar_volume", "liquidity_rank")
        .sort("liquidity_rank", "security_id")
    ) if bars.height else empty


def apply_watchlist_rule(engine: Engine, lake: Lake, as_of: date, *, top_n: int | None = None) -> list[int]:
    """Ranks `as_of`; adds every Security within the top N that is not on the Watchlist yet. Returns the ones added."""
    n = top_n_from_env() if top_n is None else top_n
    ranks = liquidity_ranks(engine, lake, as_of).filter(pl.col("liquidity_rank") <= n)
    with engine.connect() as conn:  # an Exclusion is never overridden by the rule
        excluded = set(conn.execute(text("SELECT security_id FROM watchlist_exclusions")).scalars())
    ranks = ranks.filter(~pl.col("security_id").is_in(excluded))
    added_at = datetime.now(timezone.utc)
    added = []
    with engine.begin() as conn:
        for security_id, dollars, rank in ranks.rows():
            inserted = conn.execute(
                text(
                    "INSERT INTO watchlist (security_id, added_at, added_by, qualified_on, liquidity_rank, avg_dollar_volume) "
                    "VALUES (:s, :t, 'rule', :d, :r, :v) ON CONFLICT DO NOTHING RETURNING security_id"
                ),
                {"s": security_id, "t": added_at, "d": as_of, "r": rank, "v": dollars},
            ).scalar()
            if inserted is not None:
                added.append(security_id)
    return added
