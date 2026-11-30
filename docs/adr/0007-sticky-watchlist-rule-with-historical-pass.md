# The Watchlist Rule is sticky and looks back to the History Limit

The Watchlist Rule adds a Security the first time its Liquidity Rank (20-day average dollar volume, among Securities eligible for Intraday Bars) is within the top N, default 1000. The Security then stays on the Watchlist even after its rank falls away. The rule's first run ranks every trading day back to the History Limit, not just today, and it runs that pass again whenever N is raised. The reason is the backtester: Intraday history for only today's liquid names would bake survivorship bias into exactly the data a backtest replays. Removing the Security when its rank falls would leave holes wherever its liquidity dipped. Only a Watchlist Exclusion, a removal by hand, takes a Security off, and the rule never re-adds it.

## Considered Options

- **Rank today only, going forward**: rejected because Securities that were liquid last year but have since faded or delisted would never get Intraday history.
- **Membership that tracks the rank (in while ranked, out when not)**: rejected because history would stop and start with liquidity. Sticky membership makes nightly cost grow slowly instead.
- **A fixed dollar-volume threshold**: rejected because the intake would swing with the market regime. A rank keeps the number of newcomers, and so the Massive budget, predictable.
- **Backfill newcomers' Intraday history inside nightly**: rejected because the first historical pass is about 10–17k Calls (35–60 h at 5 Calls/minute), and Requests must be waited on. A separate single-instance, scheduled `watchlist backfill` fills Coverage gaps instead.

## Consequences

- Nightly Watchlist upkeep (1 Call per Security) only ever grows. Lowering N doesn't shrink the list. Only Exclusions do.
- Raising N costs another historical pass and a new batch of backfills. Lowering it costs nothing.
- Each rule-added entry records the day it first qualified, so point-in-time eligibility could be used later without recomputation.
