"""Test helpers: the jobs no longer sync reference data themselves (nightly, weekly and backfill do, once)."""

from hundred_acre.market import jobs
from hundred_acre.market.reference import sync_reference
from hundred_acre.market.source import MarketDataUnavailable


def _sync(source, engine) -> None:
    try:
        sync_reference(source, engine)
    except MarketDataUnavailable:  # an outage test: the job under test must see the outage itself
        pass


def load_daily_bars(source, as_of, *, engine, lake):
    _sync(source, engine)
    return jobs.load_daily_bars(source, as_of, engine=engine, lake=lake)


def backfill_daily_bars(source, as_of, *, engine, lake, **kwargs):
    _sync(source, engine)
    return jobs.backfill_daily_bars(source, as_of, engine=engine, lake=lake, **kwargs)


def nvda(engine, lake, closes, loaded=None):
    """A fake source with NVDA bars for each date in `closes` (those in `loaded` are loaded into the lake, default all),
    a 1:4 split on the second date and a 1.52 dividend on the third. Returns (source, NVDA's security id)."""
    from hundred_acre.market.source import BarData, Dividend, FakeMarketDataSource, Split, TickerRecord

    source = FakeMarketDataSource()
    source.tickers_ = [TickerRecord("NVDA", "Nvidia", "CS", "stocks", "BBG000BBJQV0")]
    for d, c in closes.items():
        source.grouped_daily_bars[d] = [BarData("NVDA", c, c, c, c, 1000.0, c, 10)]
    days = list(closes)
    for d in days if loaded is None else loaded:
        sid = load_daily_bars(source, d, engine=engine, lake=lake).security_ids["NVDA"]
    source.split_list = [Split("NVDA", days[1], 1, 4, id="s1")]
    source.dividend_list = [Dividend("NVDA", days[2], 1.52, id="d1")]
    return source, sid
