# Line Items are stored per Rule Version, not computed at read time

Line Items (#138) are built from Reported Values by hand-written Line Item Rules. Each Rule Version is a separate file kept in the repo for good and never edited once named. Its Line Items are stored in DuckLake and extended every week. A build refuses a Rule Version whose file hash or build-logic version has changed since it was first built. Backtests name the Rule Version they read. This lets any backtest be reproduced, and different Rule Versions be compared or backfilled side by side, without checking out old commits. The cost is a build step in the weekly job, storage for every Rule Version, and the discipline of copying a file (never editing it) to change a rule.

## Considered Options

- **Compute Line Items at read time from the current rules**: rejected. It's simpler, with nothing to keep in sync, but every rule edit silently changes past backtest results. Reproducing or comparing an old run would mean checking out old commits.
- **Rules in code, versioned by git commit hash**: rejected. Unrelated commits would produce meaningless new versions, and a backtest can't name one meaningfully.
- **Rules in Postgres, editable from a UI**: rejected. It would take the rules out of code review and need a UI Surface.

## Consequences

- Rule Version files accumulate in the repo and are never deleted while any stored results or backtests refer to them.
- A code change to the build logic that alters output needs the build-logic version bumped, and then each Rule Version must be rebuilt on purpose.
- Weekly extensions never change past results under a Rule Version, because each newly imported quarter only adds Filings accepted later.
