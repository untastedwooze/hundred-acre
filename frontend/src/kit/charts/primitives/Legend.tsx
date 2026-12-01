export type LegendEntry = {
  id: string;
  label: string;
  color: string;
  hidden: boolean;
};

/** Series key: a swatch and label per entry; each is a toggle button that hides or shows its series. */
export function Legend({
  label,
  entries,
  onToggle,
}: {
  label: string;
  entries: LegendEntry[];
  onToggle: (id: string) => void;
}) {
  return (
    <div
      role="group"
      aria-label={label}
      style={{
        display: "flex",
        flexWrap: "wrap",
        gap: "var(--space-2, 8px)",
        marginTop: "var(--space-2, 8px)",
      }}
    >
      {entries.map((e) => (
        <button
          key={e.id}
          type="button"
          aria-pressed={!e.hidden}
          onClick={() => onToggle(e.id)}
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 6,
            padding: "2px 6px",
            border: "none",
            background: "none",
            color: "inherit",
            font: "inherit",
            cursor: "pointer",
            opacity: e.hidden ? 0.45 : 1,
            textDecoration: e.hidden ? "line-through" : "none",
          }}
        >
          <span
            aria-hidden
            style={{
              width: 10,
              height: 10,
              borderRadius: 2,
              background: e.color,
              flex: "none",
            }}
          />
          {e.label}
        </button>
      ))}
    </div>
  );
}
