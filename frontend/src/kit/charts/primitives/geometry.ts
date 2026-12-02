/**
 * The one chart-geometry token group: every pixel size, stroke width and offset the charts draw with.
 * These are numbers, not CSS values, because SVG coordinates and canvas drawing need arithmetic on them;
 * colours, fonts, spacing and opacities live in the theme tokens instead. Change a chart's proportions here.
 */
export const chartGeometry = {
  /** Plot height of a time-series chart. */
  height: 240,
  margin: { top: 16, right: 16, bottom: 28, left: 64 },
  /** Stroke width of a series line, SVG and canvas alike. */
  lineWidth: 2,
  crosshairDotRadius: 4,
  /** Event-marker rule: dash pattern and the half-width and height of its cap triangle. */
  markerDash: '4 3',
  markerCapHalf: 4,
  markerCapHeight: 6,
  axis: {
    /** Gap between the y-axis and its labels. */
    yLabelGap: 8,
    /** Distance of the x-axis labels below the axis. */
    xLabelOffset: 16,
    /** Approximate glyph width of the small numeric font, for label-fit estimates. */
    glyphWidth: 7,
    /** Padding added to the widest y label when sizing the left margin. */
    labelPad: 16,
  },
  tooltip: { top: 8, gap: 12 },
  /** PriceChart's two stacked panes: price line above, volume bars below, with a gap between. */
  price: { priceHeight: 200, volumeHeight: 64, paneGap: 16, maxBarWidth: 24 },
  diverging: {
    row: 28,
    bar: 16,
    pad: 8,
    /** Generous glyph width of the small numeric font. */
    glyphWidth: 8,
    /** Gap between a bar's end and its value label. */
    valueGap: 6,
    zeroLineWidth: 1.5,
  },
  /** PNG export: pixel scale and the legend strip drawn under the plot. */
  exportImage: { scale: 2, margin: 16, legendRow: 22, legendPad: 8, swatch: 10, swatchGap: 8 },
} as const
