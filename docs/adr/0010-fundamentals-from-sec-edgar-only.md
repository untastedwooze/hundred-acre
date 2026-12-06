# Fundamentals come from SEC EDGAR only

Point-in-time fundamentals for Own Factors come only from SEC EDGAR's XBRL data, reached through each Issuer's CIK. This settles the paid-vendor option that ADR-0004 left open. EDGAR is free and keeps every filing as it was made, so "known from" dates and original values before restatement can be rebuilt from the data itself. That is the whole point of point-in-time fundamentals. The cost is that we do the filing-date, amendment and concept-mapping work ourselves. We also accept that our Factors will drift a little from the Reference Factor Returns, which are built on Compustat.

## Considered Options

- **Massive's financials endpoint**: rejected because it is a normalized view of XBRL with no clear guarantee that original values survive restatement or that the "known from" moment is kept, which would put look-ahead bias into Own Factors.
- **A paid point-in-time vendor (Compustat-style)**: rejected for now because of the money and another account for a personal app, even though it would cover years before XBRL and match French's inputs more closely.

## Consequences

- Fundamentals coverage starts where XBRL filing does (about 2009–2011 depending on filer size), so Own Factors can only be validated over that period.
- Concept mapping is built around XBRL tags, which makes this hard to reverse.
- EDGAR is not Massive, so fetching does not go through the Request Engine. It must respect SEC fair-access rules on its own.
