# Charts come from our own kit on D3's math modules, through a closed catalog

The frontend draws every chart with its own primitives: frame, scales, axes, marks, crosshair and tooltip, zoom and pan, linked chart groups, legend toggling, and export. D3's math-only modules (`d3-scale`, `d3-shape`, `d3-array`, `d3-time`) do the calculation. React renders SVG, and canvas marks take over when a chart is dense. The primitives are private to `kit`. Pages may only use named wrappers inside a feature (such as `DrawdownChart`), and each wrapper is built on one of a small, closed set of generic forms (`TimeSeriesChart`, `DivergingChart`, `PriceChart`, …). Form props describe data, unit types and semantic tones, never colors or layout. The reason is uniformity: every visual choice comes from theme tokens, and a chart can only exist if someone decided it should.

## Considered Options

- **A high-level chart library (Recharts, ECharts, Highcharts)**: rejected because each library has its own styling system and defaults. Being strict about design would mean overriding them chart by chart, theme values would leak into each chart's settings, and the bundle cost is large.
- **visx**: rejected because it adds its own component interface and styling assumptions that we would wrap anyway. It saves little over D3's math plus our own SVG.
- **Public primitives that any page can assemble**: rejected because one-off charts multiply and drift apart.

## Consequences

- Tooltips, zoom, linking and export are our code to build and maintain. No library provides them.
- A new chart form or interaction is a deliberate change to `kit`. It is filed as a sub-issue of the design-system Feature (see 0009), and the gallery's visual snapshots review it.
- The rule that pages never import from `charts/primitives/*` is enforced by lint, not by convention.
