# hundred-acre

A personal investment portfolio backtester whose own development spend on Claude is tracked and shown as a first-class part of the product.

## Language

### Market data

**Universe**:
Every exchange-listed Security, plus any Security added to the Watchlist by hand. Over-the-counter Securities are outside the Universe unless added this way.
_Avoid_: Market, all tickers

**Security**:
One tradable share class with a continuous price history, whatever Tickers it has traded under. A renamed Ticker stays the same Security; a reused Ticker belongs to a new Security. Each Security has a type, such as common stock, ETF, ADR, preferred, warrant, unit or right.
_Avoid_: Ticker, symbol, stock, instrument

**Issuer**:
The company or fund that issues one or more Securities, such as Alphabet issuing both GOOGL and GOOG.
_Avoid_: Company, entity, CIK

**Ticker**:
The symbol a Security trades under during a given period. A Security can have several Tickers over its life, and a Ticker can belong to different Securities at different times.
_Avoid_: Symbol, security

**Reference Record**:
Massive's listing of one Ticker as used by one Security: its name, type, market, Issuer and share-class FIGI, whether it is still active, and, once inactive, the day it stopped trading. A Security has one Reference Record per Ticker it has traded under that Massive still lists.
_Avoid_: Ticker record, ticker details, listing

**Ticker History**:
Massive's dated account of every Ticker a Security has traded under and the day each began. It is fetched once per Security and again only when that Security's Reference Records change. Where it contradicts the Reference Records, the Reference Records win.
_Avoid_: Ticker events, rename log

**Provisional Security**:
A Security created from a Ticker that had no matching reference record for several trading days, marked unverified until a FIGI is attached to it.
_Avoid_: Unknown ticker, placeholder

**Quarantined Bar**:
A Bar whose Ticker could not yet be matched to any Security on its date, held apart from all other Bars until it is.
_Avoid_: Orphan, unmapped row

**Bar**:
A summary of one Security's trading over a fixed interval: open, high, low, close, volume and volume-weighted average price. Bars are always stored Unadjusted.
_Avoid_: Candle, tick, quote

**Daily Bar**:
A Bar covering one trading day.
_Avoid_: EOD price, close

**Intraday Bar**:
A Bar covering five minutes of one trading day.
_Avoid_: Minute bar, candle

**Trading Session**:
The part of a trading day a Bar falls in: overnight, pre-market, regular or after-hours. Regular hours are 9:30–16:00 ET except on half days; overnight trading belongs to the trading day it leads into.
_Avoid_: Session (that means a Claude Code conversation), market hours

**Trading Calendar**:
The record of which days a market is open and its open and close times on each, used to decide which Bars should exist.
_Avoid_: Holiday list, schedule

**Unadjusted**:
Prices and volumes exactly as they traded on the day, never restated for later splits or dividends. Adjustments are computed from Corporate Actions when data is read, so history never needs rewriting.
_Avoid_: Raw (ambiguous), as-traded

**Corporate Action**:
A dated event that changes how a Security's past prices compare with its future ones, or what its holders own: a split, a dividend, a spinoff or a Delisting.
_Avoid_: Adjustment, event

**Delisting**:
The Corporate Action that ends a Security's trading, with a terminal outcome for its holders: cash per share, conversion into another Security at a ratio, or worthless. An outcome not confirmed by hand is assumed to be cash at the last Daily Bar's close.
_Avoid_: Delisting return, termination

**Coverage**:
The record of which Bars have been fetched for each Security, bar interval and trading day, and whether each fetch was complete, empty, failed, partial or suspect (disagreeing with that day's Daily Bar).
_Avoid_: Load log, inventory

**Adjustment Factor**:
A Security's cumulative multiplier for a given day, derived from its Corporate Actions, that turns Unadjusted prices into comparable ones. The split factor covers splits only; the total-return factor also reinvests dividends.
_Avoid_: Adjusted price, multiplier

**Price Basis**:
The terms a Security's prices are read on: Unadjusted, split-adjusted (restated by the split Adjustment Factor) or total-return (restated by the total-return Adjustment Factor). Volume is always read split-adjusted, whatever the Price Basis.
_Avoid_: Adjustment mode, price type

**Daily Security Statistics**:
Per-Security, per-trading-day figures derived from Bars: realized volatility from regular-hours Intraday Bars, overnight return, dollar volume and average volume. Like all derived analytics, they can always be recomputed from Bars and Corporate Actions.
_Avoid_: Metrics, indicators, features

**Watchlist**:
The Securities whose Intraday Bars are refreshed nightly and kept back to the History Limit, added by hand or by the Watchlist Rule. All other Securities in the Universe have their Intraday Bars refreshed weekly.
_Avoid_: Curated list, portfolio

**Liquidity Rank**:
A Security's position on one trading day by its 20-day average dollar volume, among the Securities eligible for Intraday Bars.
_Avoid_: Volume rank, ADV rank

**Watchlist Rule**:
Adds a Security to the Watchlist the first time its Liquidity Rank falls within the cutoff, on any trading day back to the History Limit. A Security it adds stays on the Watchlist even after its rank falls away.
_Avoid_: Auto-add, screen

**Watchlist Exclusion**:
A Security removed from the Watchlist by hand, which the Watchlist Rule never adds back unless it is added by hand again.
_Avoid_: Blocklist, ban

### Factors

**Factor**:
A named, systematic source of return shared across many Securities, such as market, size, value, profitability, investment or momentum.
_Avoid_: Signal, style, anomaly

**Factor Return**:
A Factor's return over one period, usually the return of a long-short portfolio built to capture it.
_Avoid_: Factor value, factor level

**Reference Factor Returns**:
The Factor Returns and risk-free rate published by Kenneth French's Data Library, kept as dated vintages because each publication can restate history. They are the benchmark that Factors built in this app must reproduce.
_Avoid_: French data, FF factors, benchmark factors

**Factor Exposure**:
How strongly one Security's returns move with a Factor's returns over an estimation window, together with the alpha and fit left unexplained. A portfolio's exposure is the holdings-weighted sum of its Securities' exposures.
_Avoid_: Beta (on its own), loading, sensitivity

### Fundamentals

**Filing**:
One submission an Issuer made to SEC EDGAR, such as an annual or quarterly report or an amendment to one, kept exactly as filed and never rewritten.
_Avoid_: Report, document, submission

**Known From**:
The moment a Filing's contents became public: its acceptance by EDGAR. A Filing counts as known on a trading day only if it was accepted before that day's regular-session open.
_Avoid_: Filing date, as-of date, publication date

**Reported Value**:
One number as an Issuer reported it in one Filing, for one reporting concept, period and unit. When several Filings report the same thing, the one Known From most recently, as of the day it is read, wins. Amendments and restated prior-year comparatives therefore replace earlier values from the day they become known, without erasing them.
_Avoid_: Fact, datapoint, financial

**Line Item**:
A named accounting quantity that means the same thing for every Issuer, such as total assets or revenue, taken from one or more Reported Values whatever tags the Issuer used for it.
_Avoid_: Concept, metric, field, standardized tag

**Line Item Rules**:
The ordered choice of tags that decides, within one Filing, which Reported Value gives each Line Item. The Line Item known on a trading day comes from the Filing Known From most recently, as for Reported Values.
_Avoid_: Concept mapping, mapping, taxonomy

**Rule Version**:
A named edition of the Line Item Rules that never changes once named. Line Items are kept under every Rule Version, so any backtest can name the Rule Version it reads.
_Avoid_: Mapping version, commit

### Massive access

**Request Engine**:
The single process that makes every Call to Massive, serving queued Requests from all callers in priority order within Massive's rate limit. It is either running or **halted**; a halted Request Engine makes no Calls until resumed by hand, typically after Massive rejects its credentials.
_Avoid_: Rate limiter, throttle, API client, engine (that means a database connection)

**Request**:
A caller's ask for one Massive query, waiting in the Request Engine's queue with a priority class and kept together with every response it received. Answering one Request can take several Calls, one per page of results. Identical Requests asked for at the same time are answered once. A Request is **queued**, **in progress**, **complete**, **failed** (a permanent error or too many transient ones) or **abandoned** (no caller was still waiting for it).
_Avoid_: Job, task, fetch

**Priority Class**:
The named urgency of a Request, which decides the order the Request Engine serves them in: interactive (a person is waiting), nightly Watchlist, nightly Daily, weekly Universe, then backfill.
_Avoid_: Priority number, weight

**History Limit**:
The earliest trading day Massive will serve on our plan: a fixed span of years back from today, so it moves forward one day each day.
_Avoid_: Plan limit, lookback, cutoff

**Call**:
One HTTP hit against Massive, made while answering a Request. Calls are what Massive's rate limit counts.
_Avoid_: Request (that means the whole query), hit

### Development spend

**Spend**:
The API-equivalent dollar cost of Claude usage: usage priced by the Price Schedule in effect at the time each message was made. It is an estimate of value consumed, not an amount billed.
_Avoid_: Credits, bill, charge, actual cost

**Price Schedule**:
The dated record of Anthropic's list prices for each model, token type and pricing modifier (cache lifetime, long context, server tools, fast mode), used to turn token counts into Spend. Usage for a model not listed in it is **unpriced**: counted in tokens but flagged as having no dollar value.
_Avoid_: Rate card, pricing

**Usage Ledger**:
The permanent, append-only record of every Claude message's model and token counts across the project's development history. It is the single source of truth for Spend.
_Avoid_: Cost log, transcript

**Session**:
One Claude Code conversation, including any subagents it spawns. It is the unit of attribution: each Session's Spend belongs to exactly one Feature or to Overhead.
_Avoid_: Conversation, chat, run

**Feature**:
A unit of product work defined by one top-level GitHub issue (an issue with no parent), together with all of its descendant sub-issues. A Feature's Spend is the total Spend of all work attributed to it or any of its sub-issues, including bugs later filed against it.
_Avoid_: Ticket, task, story, epic

**Build Spend**:
A Feature's Spend incurred before its top-level issue was first closed.
_Avoid_: Initial cost, dev cost

**Maintenance Spend**:
A Feature's Spend incurred after its top-level issue was first closed, typically from bugs filed as its sub-issues.
_Avoid_: Bug cost, upkeep

**UI Surface**:
A named part of the web interface built by a Feature, declared on that Feature's issue, where its Spend is displayed.
_Avoid_: Page, screen, component

**Attribution**:
The assignment of a Session to one Feature or to Overhead. An Attribution is either inferred from the Session's activity or set manually, and a manual Attribution always overrides an inferred one.
_Avoid_: Tag, label, allocation

**Stage**:
The step of the development pipeline a Session performs: grill, spec, implement, review, fix, or other. It is inferred from the first pipeline skill the Session runs.
_Avoid_: Phase, step

**Overhead**:
Spend that is not attributed to any Feature, such as setup, triage, or cross-cutting maintenance. It is always counted in total Spend.
_Avoid_: Unattributed, misc, other
