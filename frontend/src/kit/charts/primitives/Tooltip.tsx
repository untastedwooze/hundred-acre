export type TooltipRow = { key: string; label: string; color: string; value: string }

/** HTML tooltip anchored at a pixel x inside a relatively positioned container. */
export function Tooltip({ x, containerWidth, heading, rows }: { x: number; containerWidth: number; heading: string; rows: TooltipRow[] }) {
  const flip = x > containerWidth / 2
  return (
    <div
      role="tooltip"
      style={{
        position: 'absolute',
        top: 8,
        left: flip ? undefined : x + 12,
        right: flip ? containerWidth - x + 12 : undefined,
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
          <span aria-hidden style={{ color: r.color }}>● </span>
          {r.label}: <strong>{r.value}</strong>
        </div>
      ))}
    </div>
  )
}
