# Changes to the frontend kit are Spend of the design-system Feature

Every change to `kit` is filed as a sub-issue of the design-system Feature and done in its own Session. That covers themes and tokens, chart primitives and forms, the table kit and the formatters. The change is made before the Feature that needs it builds its wrapper. Forms are built only when a first wrapper needs them, so without this rule the cost of shared design work would land on whichever Feature happened to need it first. That Feature's SpendBadge would be inflated, and the gallery's SpendBadge would understate what the design system really cost. Under this rule the original kit is the design-system Feature's Build Spend, and later additions are its Maintenance Spend.

## Considered Options

- **The Feature that needed the change pays for it**: rejected because it skews both badges. It is simpler only because it avoids filing an extra issue.
- **Decide case by case**: rejected because Spend comparisons between Features would stop being consistent.

## Consequences

- A Feature that needs a new form waits for the kit sub-issue to close first. Work involving the kit comes in two Sessions: one for the form, one for the wrapper.
- Moving the existing Spend and Factors pages onto the kit is also Spend of the design-system Feature.
