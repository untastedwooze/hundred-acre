"""The Watchlist: Securities whose Intraday Bars are refreshed nightly. Adding one backfills its Intraday history."""

import json
from datetime import date

from sqlalchemy import Engine, text

from hundred_acre.market.lake import Lake
from hundred_acre.market.priority import PriorityClass, at_priority
from hundred_acre.market.reference import (
    _build_periods, _one_per_delisting, _security_type, _write_periods, earlier_holder_end_stored, records_json, security_on,
)
from hundred_acre.market.source import MarketDataSource


def add_to_watchlist(source: MarketDataSource, engine: Engine, lake: Lake, ticker: str, *, as_of: date, today: date | None = None) -> int:
    """Put the Security `ticker` referred to on `as_of` on the Watchlist and backfill its missing Intraday history.

    An over-the-counter Ticker the Universe does not hold yet is added to it by hand here. Returns the Security id.
    Raises ValueError if the source knows no such Ticker.
    """
    security_id = security_on(engine, ticker, as_of)
    source = at_priority(source, PriorityClass.INTERACTIVE)  # a person is waiting on the lookup
    if security_id is None:
        security_id = _create_security(source, engine, ticker)
    with engine.begin() as conn:
        conn.execute(text("DELETE FROM watchlist_exclusions WHERE security_id = :s"), {"s": security_id})
        # A Security already on the Watchlist keeps its first provenance.
        conn.execute(
            text("INSERT INTO watchlist (security_id, added_by) VALUES (:s, 'hand') ON CONFLICT DO NOTHING"),
            {"s": security_id},
        )
    from hundred_acre.market.jobs import backfill_intraday_bars  # jobs imports this module

    backfill = at_priority(source, PriorityClass.BACKFILL)
    backfill_intraday_bars(backfill, as_of, engine=engine, lake=lake, security_ids=[security_id], today=today)
    return security_id


BACKFILL_LOCK_KEY = 0x57415442  # "WATB": held while a `watchlist backfill` runs, so a second run exits at once


def backfill_watchlist(source: MarketDataSource, as_of: date, *, engine: Engine, lake: Lake) -> bool:
    """Fill missing Intraday Coverage for every Watchlist Security back to the History Limit, at backfill priority.

    Covered days are skipped, so a re-run costs nothing and an interrupted one resumes. Single-instance: returns False
    without doing anything while another run holds the Postgres advisory lock.
    """
    from hundred_acre.market.jobs import backfill_intraday_bars  # jobs imports this module

    with engine.connect() as conn:
        if not conn.execute(text("SELECT pg_try_advisory_lock(:k)"), {"k": BACKFILL_LOCK_KEY}).scalar_one():
            return False
        try:
            backfill_intraday_bars(at_priority(source, PriorityClass.BACKFILL), as_of, engine=engine, lake=lake)
        finally:
            conn.execute(text("SELECT pg_advisory_unlock(:k)"), {"k": BACKFILL_LOCK_KEY})
    return True


def remove_from_watchlist(engine: Engine, security_id: int, *, today: date) -> None:
    """Stop nightly Intraday refreshes for the Security and record an Exclusion; its stored Bars and Coverage stay."""
    with engine.begin() as conn:
        conn.execute(text("DELETE FROM watchlist WHERE security_id = :s"), {"s": security_id})
        conn.execute(
            text(
                "INSERT INTO watchlist_exclusions (security_id, excluded_on) VALUES (:s, :d) "
                "ON CONFLICT (security_id) DO UPDATE SET excluded_on = EXCLUDED.excluded_on"
            ),
            {"s": security_id, "d": today},
        )


def watchlist(engine: Engine) -> list[int]:
    """Security ids on the Watchlist."""
    with engine.connect() as conn:
        return list(conn.execute(text("SELECT security_id FROM watchlist ORDER BY security_id")).scalars())


_LAST_TICKER = (
    "(SELECT ticker FROM ticker_periods p WHERE p.security_id = {t}.security_id "
    "ORDER BY valid_from DESC NULLS LAST LIMIT 1)"
)


def watchlist_entries(engine: Engine) -> list[tuple]:
    """Each Watchlist entry: (ticker, security_id, added_by, added_at, qualified_on, liquidity_rank, avg_dollar_volume)."""
    with engine.connect() as conn:
        return [tuple(r) for r in conn.execute(text(
            f"SELECT {_LAST_TICKER.format(t='w')}, security_id, added_by, added_at, qualified_on, liquidity_rank, avg_dollar_volume "
            "FROM watchlist w ORDER BY security_id"
        ))]


def watchlist_exclusions(engine: Engine) -> list[tuple]:
    """Each Exclusion: (ticker, security_id, excluded_on)."""
    with engine.connect() as conn:
        return [tuple(r) for r in conn.execute(text(
            f"SELECT {_LAST_TICKER.format(t='e')}, security_id, excluded_on FROM watchlist_exclusions e ORDER BY security_id"
        ))]


def non_watchlist_security_ids(engine: Engine, *, skipped_types: tuple[str, ...] = ()) -> list[int]:
    """Securities off the Watchlist whose type is not in `skipped_types` (an unknown type is kept)."""
    with engine.connect() as conn:
        return list(
            conn.execute(
                text(
                    "SELECT security_id FROM securities WHERE security_id NOT IN (SELECT security_id FROM watchlist) "
                    "AND (type IS NULL OR type <> ALL(:skipped)) ORDER BY security_id"
                ),
                {"skipped": list(skipped_types)},
            ).scalars()
        )


def _create_security(source: MarketDataSource, engine: Engine, ticker: str) -> int:
    records = source.lookup_ticker(ticker)
    if not records:
        raise ValueError(f"unknown Ticker {ticker!r}")
    last = records[-1]
    # The lookup returns every holder of the Ticker; this Security is the one share-class FIGI of the last record.
    own = [r for r in records if r.share_class_figi == last.share_class_figi] if last.share_class_figi else [last]
    recs = _one_per_delisting(own)
    rec = recs[-1]
    with engine.begin() as conn:
        if rec.cik:
            conn.execute(
                text("INSERT INTO issuers (cik, name) VALUES (:c, :n) ON CONFLICT (cik) DO UPDATE SET name = EXCLUDED.name"),
                {"c": rec.cik, "n": rec.name},
            )
        if rec.share_class_figi:
            security_id = conn.execute(
                text("SELECT security_id FROM securities WHERE share_class_figi = :f"), {"f": rec.share_class_figi}
            ).scalar()
            if security_id is not None:  # the FIGI is already in the Universe: its periods came from the reference sync
                return security_id
        # No FIGI: unverified until one is attached, like a Provisional Security.
        security_id = conn.execute(
            text(
                "INSERT INTO securities (share_class_figi, name, type, issuer_cik, verified, market, reference_records) "
                "VALUES (:f, :n, :t, :c, :v, :m, CAST(:r AS jsonb)) RETURNING security_id"
            ),
            {"f": rec.share_class_figi, "n": rec.name, "t": _security_type(rec.type), "c": rec.cik,
             "v": rec.share_class_figi is not None, "m": rec.market,
             "r": json.dumps(records_json(own)) if rec.share_class_figi else None},
        ).scalar_one()
        # Same period rule as the reference sync, with no Ticker History yet. That is fetched later: a Security with no
        # `ticker_history` row is the queue, and `market ticker-history` and `backfill` fetch exactly those.
        _write_periods(conn, security_id, _build_periods(recs, earlier_holder_end_stored(conn, recs[0]), []))
    return security_id
