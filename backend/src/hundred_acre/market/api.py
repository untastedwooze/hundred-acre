"""Thin HTTP layer over the market package: Ticker resolution and Factor Exposures (#47)."""

from datetime import date
from functools import lru_cache
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy import Engine, create_engine, text

from hundred_acre.market.db import market_database_url
from hundred_acre.market.factors import FACTOR_LABELS, FRENCH_ATTRIBUTION, MODELS, latest_vintage, lookup_factor_exposures
from hundred_acre.market.lake import Lake, read_bars
from hundred_acre.market.reference import security_on
from hundred_acre.market.trading_calendar import read_trading_calendar

router = APIRouter(prefix="/api/market")


# Response models exist so the generated OpenAPI schema (and the frontend types made from it) is exact.


class Beta(BaseModel):
    factor: str
    value: float
    t: float


class ExposurePoint(BaseModel):
    window_start: str
    window_end: str
    n_obs: int
    alpha: float
    t_alpha: float
    r_squared: float
    betas: list[Beta]


class Vintage(BaseModel):
    vintage: str
    imported_at: str
    through_date: str


class VintageReport(BaseModel):
    vintage: str | None
    imported_at: str | None
    through_date: str | None
    attribution: str


class FactorExposures(BaseModel):
    ticker: str
    model: str
    vintage: Vintage | None
    attribution: str
    series: list[ExposurePoint]
    security_id: int | None = None
    empty_reason: str | None
    message: str | None


class ResolvedTicker(BaseModel):
    ticker: str
    security_id: int
    on: str


class TickerHistoryEntry(BaseModel):
    ticker: str
    start: str | None  # the day it began trading under this Ticker; null if before recorded history


class DelistingDetail(BaseModel):
    day: str  # last trading day
    outcome: Literal["cash", "conversion", "worthless"]
    cash_per_share: float | None
    target_security_id: int | None
    target_ticker: str | None  # the target Security's current Ticker
    ratio: float | None
    assumed: bool  # not confirmed by hand


class SecurityDetail(BaseModel):
    security_id: int
    ticker: str | None  # the current Ticker (the latest it traded under); null if it has none
    name: str | None
    type: str | None
    issuer: str | None
    active: bool  # still trading under its current Ticker
    provisional: bool  # not yet matched to a Reference Record
    ticker_history: list[TickerHistoryEntry]  # oldest first
    delisting: DelistingDetail | None


class SecuritySearchResult(BaseModel):
    security_id: int
    ticker: str | None  # the current Ticker
    matched_ticker: str | None  # the Ticker that matched, when it is not the current one
    name: str | None
    type: str | None
    active: bool
    provisional: bool


SEARCH_LIMIT = 10

# Per Security, its best match: exact Ticker (0), current-Ticker prefix (1), historical-Ticker prefix (2), name (3).
_SEARCH_SQL = text(
    """
    WITH cur AS (
        SELECT DISTINCT ON (security_id) security_id, ticker, valid_to FROM ticker_periods
        ORDER BY security_id, valid_from DESC NULLS LAST
    ), hits AS (
        SELECT p.security_id, p.ticker AS matched,
               CASE WHEN upper(p.ticker) = upper(:q) THEN 0 WHEN p.ticker = c.ticker THEN 1 ELSE 2 END AS rank,
               COALESCE(p.valid_to, CAST('infinity' AS date)) AS recency
        FROM ticker_periods p JOIN cur c USING (security_id) WHERE p.ticker ILIKE :prefix ESCAPE '\\'
        UNION ALL
        SELECT s.security_id, NULL, 3, COALESCE(c.valid_to, CAST('infinity' AS date))
        FROM securities s LEFT JOIN issuers i ON i.cik = s.issuer_cik LEFT JOIN cur c ON c.security_id = s.security_id
        WHERE s.name ILIKE :infix ESCAPE '\\' OR i.name ILIKE :infix ESCAPE '\\'
    ), best AS (
        SELECT DISTINCT ON (security_id) * FROM hits ORDER BY security_id, rank, recency DESC
    )
    SELECT s.security_id, c.ticker, CASE WHEN b.matched IS DISTINCT FROM c.ticker THEN b.matched END AS matched_ticker,
           s.name, s.type, (c.ticker IS NOT NULL AND c.valid_to IS NULL) AS active, NOT s.verified AS provisional
    FROM best b JOIN securities s USING (security_id) LEFT JOIN cur c USING (security_id)
    ORDER BY b.rank, (c.ticker IS NOT NULL AND c.valid_to IS NULL) DESC, b.recency DESC, s.security_id DESC LIMIT :limit
    """
)

class DailyBarOut(BaseModel):
    date: str
    open: float
    high: float
    low: float
    close: float
    volume: float  # always split-adjusted
    vwap: float


class DailyBars(BaseModel):
    bars: list[DailyBarOut]
    gaps: list[str]  # Trading Calendar days between the first and last Bar with no Daily Bar


@lru_cache
def get_market_engine() -> Engine:
    return create_engine(market_database_url())


@lru_cache
def get_lake() -> Lake:
    return Lake.from_env()


def _vintage(lake: Lake) -> dict | None:
    v = latest_vintage(lake)
    if v is None:
        return None
    return {"vintage": v.vintage, "imported_at": v.imported_at.isoformat(), "through_date": str(v.last_date)}


@router.get("/tickers/{ticker}", response_model=ResolvedTicker)
def resolve_ticker(ticker: str, on: date | None = None, engine: Engine = Depends(get_market_engine)) -> dict:
    """The Security a Ticker referred to on a date (default today)."""
    on = on or date.today()
    security_id = security_on(engine, ticker, on)
    if security_id is None:
        raise HTTPException(404, f"unknown Ticker {ticker!r} on {on}")
    return {"ticker": ticker, "security_id": security_id, "on": str(on)}


@router.get("/securities", response_model=list[SecuritySearchResult])
def search_securities(q: str = "", engine: Engine = Depends(get_market_engine)) -> list[dict]:
    """Type-ahead search: Ticker prefix over current and historical Tickers, or a name substring. Best matches first."""
    q = q.strip()
    if not q:
        return []
    escaped = q.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
    with engine.connect() as conn:
        rows = conn.execute(_SEARCH_SQL, {"q": q, "prefix": f"{escaped}%", "infix": f"%{escaped}%", "limit": SEARCH_LIMIT})
        return [dict(r._mapping) for r in rows]


@router.get("/securities/{security_id}", response_model=SecurityDetail)
def security_detail(security_id: int, engine: Engine = Depends(get_market_engine)) -> dict:
    """Who a Security is: current Ticker, name, type, Issuer, and whether it is active or Provisional."""
    with engine.connect() as conn:
        row = conn.execute(
            text(
                "SELECT s.security_id, s.name, s.type, s.verified, i.name AS issuer, p.ticker, p.valid_to "
                "FROM securities s LEFT JOIN issuers i ON i.cik = s.issuer_cik "
                "LEFT JOIN LATERAL (SELECT ticker, valid_to FROM ticker_periods WHERE security_id = s.security_id "
                "ORDER BY valid_from DESC NULLS LAST LIMIT 1) p ON true WHERE s.security_id = :id"
            ),
            {"id": security_id},
        ).one_or_none()
        if row is None:
            raise HTTPException(404, f"unknown Security {security_id}")
        history = conn.execute(
            text("SELECT ticker, valid_from FROM ticker_periods WHERE security_id = :id ORDER BY valid_from NULLS FIRST, period_id"),
            {"id": security_id},
        ).all()
        d = conn.execute(
            text(
                "SELECT d.delisted_on, d.outcome, d.cash_per_share, d.target_security_id, d.ratio, d.assumed, "
                "(SELECT ticker FROM ticker_periods WHERE security_id = d.target_security_id "
                "ORDER BY valid_from DESC NULLS LAST LIMIT 1) AS target_ticker "
                "FROM delistings d WHERE d.security_id = :id"
            ),
            {"id": security_id},
        ).one_or_none()
    delisting = None if d is None else {
        "day": str(d.delisted_on), "outcome": d.outcome, "cash_per_share": d.cash_per_share,
        "target_security_id": d.target_security_id, "target_ticker": d.target_ticker, "ratio": d.ratio, "assumed": d.assumed,
    }
    return {
        "security_id": row.security_id, "ticker": row.ticker, "name": row.name, "type": row.type, "issuer": row.issuer,
        "active": row.ticker is not None and row.valid_to is None, "provisional": not row.verified,
        "ticker_history": [{"ticker": h.ticker, "start": None if h.valid_from is None else str(h.valid_from)} for h in history],
        "delisting": delisting,
    }


_BAR_FIELDS = ["trading_date", "open", "high", "low", "close", "volume", "vwap"]


@router.get("/securities/{security_id}/daily-bars", response_model=DailyBars)
def daily_bars(
    security_id: int,
    basis: Literal["split", "total_return", "unadjusted"] = "split",
    engine: Engine = Depends(get_market_engine),
    lake: Lake = Depends(get_lake),
) -> dict:
    """A Security's full Daily Bar history on a Price Basis (volume is always split-adjusted), plus missing trading days."""
    with engine.connect() as conn:
        if conn.execute(text("SELECT 1 FROM securities WHERE security_id = :id"), {"id": security_id}).first() is None:
            raise HTTPException(404, f"unknown Security {security_id}")
    df = read_bars(lake, [security_id], date.min, date.max, columns=_BAR_FIELDS, basis="none" if basis == "unadjusted" else basis)
    if basis == "unadjusted" and df.height:
        df = df.with_columns(read_bars(lake, [security_id], date.min, date.max, columns=["volume"], basis="split")["volume"])
    if df.height == 0:
        return {"bars": [], "gaps": []}
    days = df["trading_date"].to_list()
    calendar = read_trading_calendar(engine, days[0], days[-1])["trading_date"].to_list()
    have = set(days)
    return {
        "bars": [{**{k: r[k] for k in _BAR_FIELDS[1:]}, "date": str(r["trading_date"])} for r in df.iter_rows(named=True)],
        "gaps": [str(d) for d in calendar if d not in have],
    }


@router.get("/factors/vintage", response_model=VintageReport)
def factor_vintage(lake: Lake = Depends(get_lake)) -> dict:
    """The Reference Factor Return vintage in use and its through-date; `vintage` is null before the first import."""
    return {**(_vintage(lake) or {"vintage": None, "imported_at": None, "through_date": None}), "attribution": FRENCH_ATTRIBUTION}


@router.get("/factors/exposures", response_model=FactorExposures)
def factor_exposures(
    ticker: str,
    model: Literal["ff6", "ff3", "capm"] = "ff6",
    on: date | None = None,
    engine: Engine = Depends(get_market_engine),
    lake: Lake = Depends(get_lake),
) -> dict:
    """One Security's rolling Factor Exposures for a model. Always 200: when there is nothing to chart,
    `series` is empty and `empty_reason`/`message` say why."""
    on = on or date.today()
    vintage = _vintage(lake)
    base = {"ticker": ticker, "model": model, "vintage": vintage, "attribution": FRENCH_ATTRIBUTION, "series": []}

    found = lookup_factor_exposures(engine, lake, ticker, model, on)
    if found.exposures is None:
        return {**base, "empty_reason": found.empty_reason, "message": found.message}
    df, security_id = found.exposures, found.security_id
    series = [
        {
            "window_start": str(r["window_start"]), "window_end": str(r["window_end"]), "n_obs": r["n_obs"],
            "alpha": r["alpha"], "t_alpha": r["t_alpha"], "r_squared": r["r_squared"],
            "betas": [{"factor": FACTOR_LABELS[f], "value": r[f"beta_{f}"], "t": r[f"t_{f}"]} for f in MODELS[model]],
        }
        for r in df.sort("window_end").iter_rows(named=True)
    ]
    return {**base, "security_id": security_id, "series": series, "empty_reason": None, "message": None}
