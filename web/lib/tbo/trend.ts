// Toners and parts used per month, for the figures above the Digital TBO tables.
import { FM, FYS, parseCut, tOf } from "./bs";

/** The finished months that have data, oldest first. */
export function monthlyUse(ds: { set: any[]; monthly: any[]; products: any[] }) {
  const cut = parseCut(ds.set.find((s) => s.setting_key === "consumption_complete_through")?.value_text, tOf("2083-84", 3));
  const inScope = new Set(ds.products.filter((p) => p.in_scope && !p.merged_into).map((p) => p.product_code));
  const by = new Map<number, number>();
  for (const r of ds.monthly) {
    if (!inScope.has(r.product_code) || !FYS.includes(r.fiscal_year)) continue;
    const t = tOf(r.fiscal_year, r.fiscal_month);
    if (t <= cut) by.set(t, (by.get(t) ?? 0) + Number(r.consumption));
  }
  return [...by].sort((a, b) => a[0] - b[0]).map(([t, value]) => ({ t, value, month: FM[((t % 12) + 12) % 12], date: String(t) }));
}
