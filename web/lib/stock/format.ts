const nf0 = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 });
const nf1 = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 1 });
const nf2 = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 2 });

/** Quantity: whole numbers stay whole, fractions keep up to 2 decimals. */
export function qty(n: number | null | undefined): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return "";
  const r = Math.round(n * 100) / 100;
  if (r === 0) return "0";
  return Number.isInteger(r) ? nf0.format(r) : nf2.format(r);
}

/** Forecast-style numbers: whole above 10, one decimal below. */
export function est(n: number | null | undefined): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return "";
  return Math.abs(n) >= 10 ? nf0.format(Math.round(n)) : nf1.format(n);
}

export function one(n: number | null | undefined): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return "";
  return nf1.format(n);
}

/** Rupees in lakh / crore style for KPI tiles. */
export function money(n: number): string {
  const abs = Math.abs(n);
  if (abs >= 1e7) return `Rs ${nf2.format(n / 1e7)} cr`;
  if (abs >= 1e5) return `Rs ${nf2.format(n / 1e5)} lakh`;
  return `Rs ${nf0.format(n)}`;
}

export function moneyFull(n: number): string {
  return nf0.format(Math.round(n));
}

export function pct(n: number | null): string {
  if (n === null || !Number.isFinite(n)) return "–";
  return `${n > 0 ? "+" : ""}${nf1.format(n * 100)}%`;
}

export function statusClass(s: string): string {
  return s.toLowerCase().replace(/\s+/g, "-");
}
