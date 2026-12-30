import { FISCAL_MONTHS } from "@/lib/stock/bs";

/** Two series by fiscal month (Shrawan to Asar): previous year beside current year. */
export default function BarChart({
  previous, current, previousLabel, currentLabel, format, title,
}: {
  previous: number[]; current: number[]; previousLabel: string; currentLabel: string;
  format: (n: number) => string; title: string;
}) {
  const W = 1000, H = 260, left = 56, right = 12, top = 12, bottom = 28;
  const max = Math.max(1, ...previous, ...current);
  const step = niceStep(max / 4);
  const ticks = Array.from({ length: Math.ceil(max / step) + 1 }, (_, i) => i * step);
  const yMax = Math.max(max, ticks.at(-1)!);
  const plotW = W - left - right, plotH = H - top - bottom;
  const slot = plotW / 12, bw = Math.min(26, slot / 2 - 6);
  const y = (v: number) => top + plotH - (Math.max(0, v) / yMax) * plotH;
  return (
    <div>
      <div className="legend">
        <span><span className="swatch" style={{ background: "var(--prev)" }} />{previousLabel}</span>
        <span><span className="swatch" style={{ background: "var(--o)" }} />{currentLabel}</span>
      </div>
      <svg className="chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={title}>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={left} x2={W - right} y1={y(t)} y2={y(t)} stroke="var(--rule)" />
            <text x={left - 6} y={y(t) + 4} textAnchor="end" fontSize="12" fill="var(--ink-3)">{format(t)}</text>
          </g>
        ))}
        {FISCAL_MONTHS.map((m, i) => {
          const cx = left + slot * i + slot / 2;
          return (
            <g key={m}>
              <rect x={cx - bw - 1} y={y(previous[i])} width={bw} height={top + plotH - y(previous[i])} fill="var(--prev)" rx="2">
                <title>{`${m} ${previousLabel}: ${format(previous[i])}`}</title>
              </rect>
              <rect x={cx + 1} y={y(current[i])} width={bw} height={top + plotH - y(current[i])} fill="var(--o)" rx="2">
                <title>{`${m} ${currentLabel}: ${format(current[i])}`}</title>
              </rect>
              <text x={cx} y={H - 10} textAnchor="middle" fontSize="12" fill="var(--ink-3)">{m.slice(0, 3)}</text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}

function niceStep(raw: number): number {
  if (raw <= 0) return 1;
  const p = 10 ** Math.floor(Math.log10(raw));
  const n = raw / p;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * p;
}
