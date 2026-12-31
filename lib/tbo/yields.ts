// Which toner items need a rated yield, so a newly added toner shows up where its yield and coverage are entered.
import type { DataSet } from './forecast'
export const COLOUR_ORDER = 'KCMY'
export interface TonerItem { family: string; colour: string; names: string[]; label: string }
/** Every toner family and colour in the report, plus any yield row that has no product behind it */
export function tonerItems(d: Pick<DataSet, 'products' | 'yld'>): TonerItem[] {
  const m = new Map<string, TonerItem>(), targets = new Set(d.products.filter(p => p.merged_into).map(p => p.merged_into))
  for (const p of d.products) if (p.in_scope && p.item_type === 'Toner' && p.family && p.colour && p.colour.length === 1 && 'KCMY'.includes(p.colour)) {
    const k = `${p.family}|${p.colour}`; const it: TonerItem = m.get(k) || { family: p.family, colour: p.colour, names: [], label: `${p.family} ${p.colour}` }; it.names.push(p.display_name || p.product_name); if (targets.has(p.product_code)) it.label = p.display_name || p.product_name; m.set(k, it)
  }
  for (const y of d.yld) { const k = `${y.family}|${y.colour}`; if (!m.has(k)) m.set(k, { family: y.family, colour: y.colour, names: [] as string[], label: `${y.family} ${y.colour}` }) }
  return [...m.values()].sort((a, b) => a.family.localeCompare(b.family) || COLOUR_ORDER.indexOf(a.colour) - COLOUR_ORDER.indexOf(b.colour))
}
export const notNeeded = (set: any[], family: string) => set.some(s => s.scope === 'family' && s.scope_key === family && s.setting_key === 'yield_not_needed' && s.bs_month == null && Number(s.value_num) === 1)
/** Toner items with no rated yield that are not marked "no yield needed" */
export function missingYield(d: Pick<DataSet, 'products' | 'yld' | 'set'>) {
  return tonerItems(d).filter(i => !d.yld.some(y => y.family === i.family && y.colour === i.colour) && !notNeeded(d.set, i.family))
}
