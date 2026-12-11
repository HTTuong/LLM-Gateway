export interface LegendItem {
  label: string;
  color: string;
  shape: 'rect' | 'line';
}

/** Legend keys mirror the mark: a swatch for columns, a short line for lines. Text stays in ink. */
export function Legend({ items }: { items: LegendItem[] }) {
  if (items.length < 2) return null;
  return (
    <ul className="legend">
      {items.map((item) => (
        <li key={item.label}>
          <svg width="16" height="10" aria-hidden="true">
            {item.shape === 'rect' ? (
              <rect x="3" y="0" width="10" height="10" rx="2" fill={item.color} />
            ) : (
              <line
                x1="1"
                y1="5"
                x2="15"
                y2="5"
                stroke={item.color}
                strokeWidth="2"
                strokeLinecap="round"
              />
            )}
          </svg>
          {item.label}
        </li>
      ))}
    </ul>
  );
}
