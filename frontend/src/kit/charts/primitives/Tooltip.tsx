import { chartGeometry as geo } from './geometry'

export type TooltipRow = { key: string; label: string; color?: string; value: string }

/** HTML tooltip anchored at a pixel x inside a relatively positioned container. */
export function Tooltip({ x, top = geo.tooltip.top, containerWidth, heading, rows }: { x: number; top?: number; containerWidth: number; heading: string; rows: TooltipRow[] }) {
  const flip = x > containerWidth / 2
  return (
    <div
      role="tooltip"
      style={{
        position: 'absolute',
        top,
        left: flip ? undefined : x + geo.tooltip.gap,
        right: flip ? containerWidth - x + geo.tooltip.gap : undefined,
        pointerEvents: 'none',
        background: 'var(--chart-tooltip-bg)',
        color: 'var(--chart-tooltip-text)',
        borderRadius: 'var(--radius-md)',
        padding: 'var(--space-sm) var(--space-md)',
        fontSize: 'var(--font-size-sm)',
        whiteSpace: 'nowrap',
      }}
    >
      <div>{heading}</div>
      {rows.map((r) => (
        <div key={r.key}>
          {r.color && <span aria-hidden style={{ color: r.color }}>● </span>}
          {r.label}: <strong>{r.value}</strong>
        </div>
      ))}
    </div>
  )
}
