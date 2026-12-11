export interface TooltipRow {
  label: string;
  value: string;
  color?: string;
}

interface Props {
  title: string;
  rows: TooltipRow[];
  /** Pixel position of the anchor inside the chart box. */
  x: number;
  y: number;
  chartWidth: number;
}

/** Values lead, labels follow; rows are keyed with a short line in the series color. */
export function Tooltip({ title, rows, x, y, chartWidth }: Props) {
  const flip = x > chartWidth * 0.6;
  return (
    <div
      className="tooltip"
      role="status"
      style={{
        top: y,
        ...(flip ? { right: chartWidth - x + 12 } : { left: x + 12 }),
      }}
    >
      <div className="tooltip-title">{title}</div>
      {rows.map((row) => (
        <div key={row.label} className="tooltip-row">
          {row.color ? (
            <svg width="12" height="8" aria-hidden="true">
              <line
                x1="1"
                y1="4"
                x2="11"
                y2="4"
                stroke={row.color}
                strokeWidth="2"
                strokeLinecap="round"
              />
            </svg>
          ) : (
            <span style={{ width: 12 }} />
          )}
          <strong>{row.value}</strong>
          <span className="muted">{row.label}</span>
        </div>
      ))}
    </div>
  );
}
