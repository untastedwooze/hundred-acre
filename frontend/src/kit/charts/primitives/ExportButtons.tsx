import { downloadBlob, svgToPngBlob, type LegendKey } from './exportImage'

const slug = (label: string) => label.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'chart'

const button = {
  background: 'var(--surface-raised)',
  color: 'var(--text-muted)',
  border: '1px solid var(--surface-border)',
  borderRadius: 'var(--radius-sm)',
  fontSize: 'var(--font-size-sm)',
  padding: '0 var(--space-sm)',
  cursor: 'pointer',
} as const

/** CSV and PNG export of one chart. `csv` is built lazily on click; `getSvg` finds the chart's drawing. */
export function ExportButtons({
  label,
  csv,
  getSvg,
  legend = [],
}: {
  label: string
  csv: () => string
  getSvg: () => SVGSVGElement | null
  /** Entries drawn under the plot in the PNG (the on-screen legend is HTML, so it is not part of the SVG). */
  legend?: LegendKey[]
}) {
  const name = slug(label)
  return (
    <div role="group" aria-label={`Export ${label}`} style={{ display: 'flex', gap: 'var(--space-xs)', justifyContent: 'flex-end' }}>
      <button type="button" style={button} onClick={() => downloadBlob(new Blob([csv()], { type: 'text/csv;charset=utf-8' }), `${name}.csv`)}>
        CSV
      </button>
      <button
        type="button"
        style={button}
        onClick={async () => {
          const svg = getSvg()
          if (svg) downloadBlob(await svgToPngBlob(svg, legend), `${name}.png`)
        }}
      >
        PNG
      </button>
    </div>
  )
}
