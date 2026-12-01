import '../charts.css'

export type LegendEntry = {
  id: string
  label: string
  color: string
  hidden: boolean
}

/** Series key: a swatch and label per entry; each is a toggle button that hides or shows its series. */
export function Legend({
  label,
  entries,
  onToggle,
}: {
  label: string
  entries: LegendEntry[]
  onToggle: (id: string) => void
}) {
  return (
    <div role="group" aria-label={label} className="kit-legend">
      {entries.map((e) => (
        <button key={e.id} type="button" aria-pressed={!e.hidden} onClick={() => onToggle(e.id)}>
          {/* The swatch colour is data (a series colour token reference), so it is the one inline style. */}
          <span aria-hidden className="kit-legend-swatch" style={{ background: e.color }} />
          {e.label}
        </button>
      ))}
    </div>
  )
}
