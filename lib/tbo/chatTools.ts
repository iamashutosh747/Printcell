// What the chat can look up. Every tool runs here in the browser on the same forecast result the pages use, so the chat and the dashboard always agree.
// Only item-level figures leave through these tools: no customer names, no prices.
import { FM, label } from './bs'
import { reasonOf, STATUS, statusOf } from './forecast'
import type { ItemResult, Result } from './forecast'
import { orderToday } from './orderToday'

const r0 = (v: number) => Math.round(v), r1 = (v: number) => Math.round(v * 10) / 10
const norm = (s: string) => String(s ?? '').toLowerCase().replace(/[^a-z0-9]+/g, '')
const COLOUR_WORD: Record<string, string> = { black: 'K', cyan: 'C', magenta: 'M', yellow: 'Y' }
const COLOUR_NAME: Record<string, string> = { K: 'Black', C: 'Cyan', M: 'Magenta', Y: 'Yellow' }
const TYPE_OF = (t: any) => { const s = String(t || '').toLowerCase(); return s.startsWith('t') ? 'Toner' : s.startsWith('dev') ? 'Developer' : s.startsWith('dr') ? 'Drum' : '' }
const RANK: Record<string, number> = { now: 0, soon: 1, ok: 2, over: 3, none: 4 }
const statusName = (k: string) => STATUS.find(s => s.key === k)!.name

export interface ToolCtx { r: Result }

/** Finds an item from what a person types: "TN619 M", "tn-619 magenta", "619 magenta", a product name. */
export function resolveItem(r: Result, query: string): { item?: ItemResult; matches: ItemResult[] } {
  const q = String(query || '').trim(); if (!q) return { matches: [] }
  const qn = norm(q); const exact = r.items.filter(i => norm(i.label) === qn || norm(i.family + i.colour) === qn || norm(i.key) === qn)
  if (exact.length === 1) return { item: exact[0], matches: exact }
  const words = q.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean); let colour = ''
  const rest = words.filter(w => { if (COLOUR_WORD[w]) { colour = COLOUR_WORD[w]; return false } if (w.length === 1 && 'kcmy'.includes(w) && words.length > 1) { colour = w.toUpperCase(); return false } return true })
  const hits = r.items.filter(i => { const hay = norm(i.label + ' ' + i.family + ' ' + i.names); return rest.every(w => hay.includes(w)) && (!colour || i.colour === colour) })
  if (hits.length === 1) return { item: hits[0], matches: hits }
  return { matches: hits.slice(0, 10) }
}
const miss = (name: string, m: ItemResult[]) => ({ found: false, message: m.length ? `“${name}” matches more than one item. Ask which one.` : `No item matches “${name}”.`, candidates: m.map(i => i.label) })

function arrivalLabel(r: Result, L: number) { return `${L % 1 ? 'about mid-' : ''}${label(r.months[0] + Math.floor(L))}` }

function brief(r: Result, i: ItemResult) {
  const st = statusOf(i, r.cfg.Lair)
  return { item: i.label, type: i.type, colour: COLOUR_NAME[i.colour] || i.colour, status: statusName(st), in_stock: r0(i.stock), coming: r0(i.pipeline), order_today_pieces: i.rec.total, by_air: i.rec.air, by_sea: i.rec.sea }
}

export function getItem(r: Result, name: string) {
  const { item: i, matches } = resolveItem(r, name); if (!i) return miss(name, matches)
  const st = statusOf(i, r.cfg.Lair), m = r.months, rc = i.rec
  const used12 = i.hist.slice(-12).map((v, k, a) => ({ month: label(r.origin - (a.length - 1 - k)), used: r0(v) }))
  return { found: true, item: i.label, product_names: i.names, type: i.type, family: i.family, colour: COLOUR_NAME[i.colour] || i.colour,
    status: statusName(st), why: reasonOf(i, r), in_stock_now: r0(i.stock),
    coming: { total: r0(i.pipeline), orders: i.pipeLines.map(l => ({ po: l.po || 'no reference', pieces: r0(l.qty), expected: l.t == null ? 'no month set (not counted)' : label(l.t), status: l.status === 'in_transit' ? 'in transit' : 'ordered' })) },
    forecast_method: i.hasB && i.method !== 'A' ? (i.method === 'B' ? 'clicks' : 'blend of clicks and history') : 'issue history',
    expected_use_per_month: m.map((x, k) => ({ month: label(x), pieces: r1(i.F[k]) })), expected_use_12_months: r0(i.F.reduce((a, b) => a + b, 0)),
    stock_at_month_end_if_no_new_orders: m.map((x, k) => ({ month: label(x), pieces: r0(i.proj[k]) })),
    safety_stock: { sea: i.sea.safety, air: i.air.safety }, usual_monthly_swing_in_issues: r1(i.sd),
    order_today: { air_pieces: rc.air, sea_pieces: rc.sea, total: rc.total, lasts_until: rc.lastsUntil == null ? (rc.total ? 'beyond the months worked out' : null) : label(rc.lastsUntil), months_after_sea_arrival: rc.lastsAfter == null ? null : r1(Math.max(0, rc.lastsAfter)) },
    next_order_due_by_sea: i.plan.sea.next ? { order_in: i.plan.sea.next.k === 0 ? 'now' : label(m[i.plan.sea.next.k]), pieces: i.plan.sea.next.qty, arrives: label(i.plan.sea.next.arrives) } : 'none in the next 12 months',
    used_last_12_months: used12 }
}

export function listItems(r: Result, a: { type?: string; status?: string; needs_order_today?: boolean; limit?: number }) {
  const ty = TYPE_OF(a.type), want = String(a.status || '').toLowerCase().replace(/\s+/g, '')
  const key = ({ ordernow: 'now', now: 'now', ordersoon: 'soon', soon: 'soon', ok: 'ok', overstock: 'over', over: 'over', nomovement: 'none', none: 'none' } as any)[want]
  let xs = r.items.filter(i => (!ty || i.type === ty) && (!key || statusOf(i, r.cfg.Lair) === key) && (!a.needs_order_today || i.rec.total > 0))
  xs = xs.sort((x, y) => RANK[statusOf(x, r.cfg.Lair)] - RANK[statusOf(y, r.cfg.Lair)] || y.rec.total - x.rec.total || x.label.localeCompare(y.label))
  const lim = Math.max(1, Math.min(60, Number(a.limit) || 40))
  return { count: xs.length, shown: Math.min(lim, xs.length), items: xs.slice(0, lim).map(i => brief(r, i)) }
}

export function overview(r: Result, a: { type?: string }) {
  const ty = TYPE_OF(a.type), xs = r.items.filter(i => !ty || i.type === ty), o = orderToday(r, xs, ty ? `${ty.toLowerCase()}s` : 'all items')
  const counts: Record<string, number> = {}; for (const i of xs) { const n = statusName(statusOf(i, r.cfg.Lair)); counts[n] = (counts[n] || 0) + 1 }
  return { scope: ty || 'All types', items: xs.length, in_stock_total: r0(xs.reduce((s, i) => s + i.stock, 0)), coming_total: r0(xs.reduce((s, i) => s + i.pipeline, 0)), expected_use_next_12_months: r0(xs.reduce((s, i) => s + i.F.reduce((a, b) => a + b, 0), 0)),
    by_status: counts, order_today: { items: o.ordered, air_pieces: o.air, sea_pieces: o.sea, total_pieces: o.total, headline: o.headline, sea_arrives: o.seaArrives, air_arrives: o.airArrives, shortest_cover_after_arrival_months: o.shortest == null ? null : r1(Math.max(0, o.shortest)), typical_cover_after_arrival_months: o.typical == null ? null : r1(Math.max(0, o.typical)) } }
}

export function getSettings(r: Result) {
  const s = r.season.clicks
  return { forecast_starts: label(r.months[0]), issues_complete_through: label(r.origin), clicks_complete_through: label(r.originC), lead_time_months: { sea: r.cfg.Lsea, air: r.cfg.Lair },
    order_to_last_months_after_arrival: { target: r.cfg.cov, minimum: r.cfg.covMin }, safety_factor_z: r.cfg.z,
    click_seasonality: s.ready ? { strength: s.shrink, months_of_click_history: s.months, factor_by_month: FM.map((m, k) => ({ month: m, factor: Math.round(s.idx[k] * 100) / 100 })) } : 'off: less than a year of clicks' }
}

interface Line { item?: string; qty?: number; mode?: string; arrives_in_months?: number }
/** What if these orders were placed today? Month-by-month stock with the orders arriving, and when it runs short. */
export function simulateOrders(r: Result, a: { orders?: Line[] }) {
  const lines = Array.isArray(a.orders) ? a.orders : []; if (!lines.length) return { error: 'Give at least one order line: item, qty and mode (sea or air).' }
  const by = new Map<string, { i: ItemResult; lands: { qty: number; L: number; mode: string }[] }>(), notFound: any[] = []
  for (const ln of lines) {
    const { item: i, matches } = resolveItem(r, String(ln.item || '')); const qty = Math.max(0, Math.round(Number(ln.qty) || 0))
    if (!i) { notFound.push(miss(String(ln.item || ''), matches)); continue }
    const mode = String(ln.mode || 'sea').toLowerCase(), L = mode === 'air' ? r.cfg.Lair : mode === 'sea' ? r.cfg.Lsea : Math.max(0, Number(ln.arrives_in_months) || r.cfg.Lsea)
    const e = by.get(i.key) || { i, lands: [] }; e.lands.push({ qty, L, mode: mode === 'air' || mode === 'sea' ? mode : 'custom' }); by.set(i.key, e)
  }
  const results = [...by.values()].map(({ i, lands }) => {
    const n = i.monthsX.length, add = Array(n).fill(0); for (const l of lands) { const k = Math.floor(l.L); if (k < n) add[k] += l.qty }
    let run = i.stock; const closing = i.monthsX.map((_, k) => (run += i.arrX[k] + add[k] - i.Fx[k]))
    const safe = i.sea.safety, firstL = Math.min(...lands.map(l => l.L)), lastL = Math.max(...lands.map(l => l.L))
    // when does stock reach a level? worked out inside the month it happens
    const reach = (level: number, from: number) => { for (let k = Math.floor(from); k < n; k++) if (closing[k] < level) { const open = closing[k] + i.Fx[k]; const f = i.Fx[k] > 0 ? Math.max(0, Math.min(1, (open - level) / i.Fx[k])) : 0; return k + f } return null }
    const arrivalWord = (L: number) => arrivalLabel(r, L), after = (t: number | null) => (t == null ? null : r1(Math.max(0, t - lastL)))
    const safeAt = reach(safe, lastL), emptyAt = reach(0, lastL)
    // short before the (last) order lands, using what is held and coming only
    let pre = i.stock, shortFrom: string | null = null; for (let k = 0; k < Math.min(n, Math.floor(firstL)); k++) { pre += i.arrX[k] - i.Fx[k]; if (pre < safe) { shortFrom = label(i.monthsX[k]); break } }
    const when = (t: number | null) => (t == null ? `not within the next ${n} months` : label(i.monthsX[0] + Math.floor(t)))
    return { item: i.label, in_stock_now: r0(i.stock), coming_already: r0(i.pipeline), safety_stock: safe,
      orders: lands.map(l => ({ pieces: l.qty, mode: l.mode, arrives: arrivalWord(l.L), months_to_arrive: l.L })),
      stock_before_these_orders_run_below_safety_from: shortFrom || 'does not run below safety before the orders arrive',
      stock_runs_below_safety: { month: when(safeAt), months_from_today: safeAt == null ? null : r1(safeAt), months_after_last_arrival: after(safeAt) },
      stock_runs_out: { month: when(emptyAt), months_from_today: emptyAt == null ? null : r1(emptyAt), months_after_last_arrival: after(emptyAt) },
      stock_at_month_end: i.monthsX.map((m, k) => ({ month: label(m), pieces: r0(closing[k]) })).slice(0, Math.min(n, 18)),
      dashboard_advice_today: { total: i.rec.total, by_air: i.rec.air, by_sea: i.rec.sea, target_cover_after_arrival_months: r.cfg.cov } }
  })
  return { assumption: 'Orders are placed today. Expected use and orders already coming are as on the Forecast page. “Below safety” uses the sea safety stock.', results, not_found: notFound.length ? notFound : undefined,
    total_pieces: lines.reduce((s, l) => s + Math.max(0, Math.round(Number(l.qty) || 0)), 0) }
}

export const TOOLS = ['get_item', 'list_items', 'overview', 'get_settings', 'simulate_order'] as const
export function runTool(name: string, args: any, ctx: ToolCtx): unknown {
  const r = ctx.r, a = args || {}
  try {
    switch (name) {
      case 'get_item': return getItem(r, a.name)
      case 'list_items': return listItems(r, a)
      case 'overview': return overview(r, a)
      case 'get_settings': return getSettings(r)
      case 'simulate_order': return simulateOrders(r, a)
      default: return { error: `Unknown tool ${name}` }
    }
  } catch (e: any) { return { error: String(e?.message || e) } }
}
