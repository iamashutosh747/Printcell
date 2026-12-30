// Forecast engines. Same logic as scripts/forecast.py (checked against it). All assumptions come from digital_tbo_forecast_settings.
import { bsMonth, bsYear, fmOf, label, parseCut, tFromBs, tOf } from './bs'
export type Row = Record<string, any>
export interface DataSet { monthly: Row[]; stock: Row[]; pv: Row[]; pop: Row[]; yld: Row[]; fm: Row[]; pipe: Row[]; set: Row[]; products: Row[]; cm?: Row[] }
export type Method = 'A' | 'B' | 'blend'
export const typeOf = (family: string) => (family.startsWith('TN') ? 'Toner' : family.startsWith('DV') ? 'Developer' : 'Drum')

export function settings(rows: Row[]) {
  const find = (key: string, scope: string, sk: string, y?: number, m?: number) =>
    rows.find(r => r.setting_key === key && r.scope === scope && r.scope_key === sk && (y == null ? r.bs_year == null : r.bs_year === y && r.bs_month === m))
  return {
    num(key: string, dflt: number, family?: string) {
      const f = family ? find(key, 'family', family) : undefined; if (f?.value_num != null) return Number(f.value_num)
      const g = find(key, 'global', ''); return g?.value_num != null ? Number(g.value_num) : dflt
    },
    text(key: string, dflt: string) { const g = find(key, 'global', ''); return g?.value_text ?? dflt },
    // monthly multiplier: global index x family index, 1 when not set
    idx(key: string, family: string, t: number) {
      const y = bsYear(t), m = bsMonth(t)
      const g = find(key, 'global', '', y, m), f = find(key, 'family', family, y, m)
      return (g?.value_num != null ? Number(g.value_num) : 1) * (f?.value_num != null ? Number(f.value_num) : 1)
    },
    seasonOverride(family: string, t: number) { const f = find('seasonality_index', 'family', family, bsYear(t), bsMonth(t)); return f?.value_num != null ? Number(f.value_num) : null },
  }
}

/** One order line that is on its way. `t` is null while the order has no expected month yet (those are not counted). */
export interface PipeLine { po: string; qty: number; t: number | null; status: string }
/** lead: months to arrive. window: lead plus the months it should last after arriving. demand: expected use over the window. order: pieces so stock lasts the target months after arrival; orderMin: pieces so it lasts the minimum months. */
export interface Advice { lead: number; window: number; demand: number; safety: number; order: number; orderMin: number; pip: number }
/** What to order today for one item: a small air order to bridge the gap, and a sea order for the rest. Closing stock is month by month with both placed today. */
export interface Rec {
  air: number; sea: number; total: number; mode: 'none' | 'sea' | 'air' | 'both'
  /** pieces short in the months before a sea order could arrive (what the air order bridges) */
  bridge: number; gapFrom: number | null
  /** months from today until stock reaches the safety level with the order placed (null: not within the months worked out) */
  dip: number | null; lastsAfter: number | null; lastsUntil: number | null
  closing: number[]
}
/** Seasonal index of clicks per machine for each fiscal month (Shrawan first). 1 is an average month. */
export interface ClickSeason { idx: number[]; raw: number[]; observed: number; months: number; ready: boolean; shrink: number }
/** Orders to place month by month so that stock never falls below safety at arrival (a rolling plan for one shipping mode) */
export interface OrderPlan { qty: number[]; next: { k: number; qty: number; arrives: number } | null; total: number }
export interface ItemResult {
  key: string; type: string; family: string; colour: string; names: string
  label: string; stock: number; pipeline: number; method: Method; hasB: boolean
  A: number[]; B: number[] | null; F: number[]; sd: number
  sea: Advice; air: Advice
  proj: number[]; firstBelow: string
  /** issues per month since Shrawan 2082, up to the last complete month */
  hist: number[]
  /** month by month, no new orders: stock at the start of the month, what arrives from the pipeline, stock at the end */
  opening: number[]; arrAt: number[]; pipeLines: PipeLine[]
  plan: { sea: OrderPlan; air: OrderPlan }
  rec: Rec
  /** the same use and arrivals but for every month worked out (the shown months plus the lead time and cover beyond them) */
  Fx: number[]; arrX: number[]; monthsX: number[]
}
export interface Result { months: number[]; items: ItemResult[]; origin: number; originC: number; cfg: Record<string, number>; season: { clicks: ClickSeason; consumption: Record<string, number[]> } }

/** Clicks per machine for each month, compared with the average month of the year. Only machine models with a toner family count, and a month's first reading of a new machine is left out (as in the forecast). With less than a year of clicks there is no seasonality (all 1). */
export function clickSeasonality(d: DataSet, originC: number, shrink: number): ClickSeason {
  const mapped = new Set(d.fm.map(r => r.machine_series)), pm = new Map<number, { c: number; n: number }>()
  for (const r of d.pv) { if (!mapped.has(r.machine_series)) continue; const t = tFromBs(r.bs_year, r.bs_month); if (t < 0 || t > originC) continue; const a = pm.get(t) || { c: 0, n: 0 }; a.c += Number(r.clicks_total) - Number(r.new_machine_clicks); a.n += Number(r.machines_read) - Number(r.new_machines); pm.set(t, a) }
  const sum = Array(12).fill(0), cnt = Array(12).fill(0); for (const [t, a] of pm) if (a.n > 0) { sum[t % 12] += a.c / a.n; cnt[t % 12]++ }
  const observed = cnt.filter(c => c > 0).length, months = [...pm.values()].filter(a => a.n > 0).length
  if (observed < 12) return { idx: Array(12).fill(1), raw: Array(12).fill(1), observed, months, ready: false, shrink }
  const mm = sum.map((s, m) => s / cnt[m]), mu = mm.reduce((a, b) => a + b, 0) / 12, raw = mm.map(v => (mu > 0 ? v / mu : 1))
  const soft = raw.map(v => 1 + shrink * (v - 1)), norm = soft.reduce((a, b) => a + b, 0) / 12
  return { idx: soft.map(v => v / norm), raw, observed, months, ready: true, shrink }
}
const demandOver = (f: number[], L: number) => { const full = Math.floor(L), part = L - full; return f.slice(0, full).reduce((a, b) => a + b, 0) + (full < f.length ? part * f[full] : 0) }
const sstd = (v: number[]) => { const n = v.length; if (n < 2) return 0; const m = v.reduce((a, b) => a + b, 0) / n; return Math.sqrt(v.reduce((a, b) => a + (b - m) ** 2, 0) / (n - 1)) }

export function compute(d: DataSet, method: Method, horizon = 12): Result {
  const S = settings(d.set)
  const origin = parseCut(S.text('consumption_complete_through', '2083-84:3'), tOf('2083-84', 3))
  const originC = parseCut(S.text('clicks_complete_through', '2083-84:4'), tOf('2083-84', 4))
  const baseN = S.num('base_months', 12), shrink = S.num('seasonality_shrink', 0.5), clickN = S.num('clicks_avg_months', 12)
  const cShrink = S.num('seasonality_clicks_shrink', 0.5), cov = S.num('cover_after_arrival_target', 4), covMin = Math.min(cov, S.num('cover_after_arrival_min', 3))
  const ratedCov = S.num('rated_coverage_pct', 5), z = S.num('safety_z', 1.28), Lsea = S.num('lead_time_sea_months', 5.5), Lair = S.num('lead_time_air_months', 1.5)
  // the plan looks one lead time beyond the months shown, so it works from a longer run of months
  const monthsX = Array.from({ length: horizon + Math.ceil(Math.max(Lsea, Lair)) + 1 }, (_, i) => originC + 1 + i), months = monthsX.slice(0, horizon)
  // ---- items and history (superseded products roll into their family + colour)
  const prod = new Map<number, Row>(d.products.map(p => [p.product_code, p]))
  const items = new Map<string, { family: string; colour: string; names: string[]; old: string[]; label: string }>()
  const targets = new Set(d.products.filter(p => p.merged_into).map(p => p.merged_into))
  for (const p of d.products) if (p.in_scope && p.family) {
    const k = `${p.family}|${p.colour}`; const it = items.get(k) || { family: p.family, colour: p.colour, names: [] as string[], old: [] as string[], label: `${p.family} ${p.colour}` }; const nm = p.display_name || p.product_name
    if (p.merged_into) it.old.push(nm); else { it.names.push(nm); if (targets.has(p.product_code)) it.label = nm }
    items.set(k, it)
  }
  const cons = new Map<string, number[]>(); for (const k of items.keys()) cons.set(k, Array(origin + 1).fill(0))
  for (const r of d.monthly) { const k = `${r.family}|${r.colour}`; const t = tOf(r.fiscal_year, r.fiscal_month); const a = cons.get(k); if (a && t >= 0 && t <= origin) a[t] += Number(r.consumption) }
  // ---- Method A
  const famTot = new Map<string, number[]>()
  for (const [k, a] of cons) { const f = k.split('|')[0]; const t = famTot.get(f) || Array(origin + 1).fill(0); a.forEach((v, i) => (t[i] += v)); famTot.set(f, t) }
  const seas = new Map<string, number[]>()
  for (const [f, tot] of famTot) {
    const mean = tot.reduce((a, b) => a + b, 0) / tot.length
    const sum = Array(12).fill(0), cnt = Array(12).fill(0); tot.forEach((v, i) => { sum[i % 12] += v; cnt[i % 12]++ })
    seas.set(f, sum.map((s, m) => (cnt[m] && mean > 0 ? 1 + shrink * (s / cnt[m] / mean - 1) : 1)))
  }
  const seasAt = (f: string, t: number) => S.seasonOverride(f, t) ?? seas.get(f)![t % 12]
  const A = new Map<string, number[]>()
  for (const [k, a] of cons) {
    const f = k.split('|')[0]; const ts = a.map((_, i) => i).filter(i => i > origin - baseN && i <= origin)
    const base = ts.reduce((s, i) => s + a[i] / seasAt(f, i), 0) / Math.max(1, ts.length)
    A.set(k, monthsX.map(m => Math.max(0, base * seasAt(f, m) * S.idx('increase_index', f, m))))
  }
  // ---- Method B (clicks)
  const eff = (fam: string, col: string) => {
    const y = d.yld.find(r => r.family === fam && r.colour === col); if (!y) return null
    const cov = col === 'K' ? S.num('coverage_black_pct', 10, fam) : S.num('coverage_colour_pct', 15, fam)
    return (Number(y.rated_yield_pages) * ratedCov) / cov
  }
  const cs = clickSeasonality(d, originC, cShrink), cIdx = (t: number) => cs.idx[((t % 12) + 12) % 12]
  const machFam = new Map<string, string>(d.fm.map(r => [r.machine_series, r.family]))
  const B = new Map<string, number[]>()
  const machines = [...new Set(d.pv.map(r => r.machine_series))]
  for (const m of machines) {
    const fam = machFam.get(m); if (!fam) continue
    let cl = 0, ct = 0
    for (const r of d.pv.filter(r => r.machine_series === m)) { const t = tFromBs(r.bs_year, r.bs_month); if (t > originC - clickN && t <= originC) { cl += (Number(r.clicks_total) - Number(r.new_machine_clicks)) / cIdx(t); ct += Number(r.machines_read) - Number(r.new_machines) } }
    if (!ct) continue
    const avg = cl / ct
    const now = d.pop.find(r => r.machine_series === m && !r.is_planned && tFromBs(r.bs_year, r.bs_month) === originC)?.machines ?? 0
    // planned additions: the manual list plus customers' planned machines (one each, from their start month; no month means from the first forecast month)
    const planned = d.pop.filter(r => r.machine_series === m && r.is_planned).map(r => ({ t: tFromBs(r.bs_year, r.bs_month), n: Number(r.machines) }))
    for (const c of d.cm || []) if (c.status === 'planned' && c.machine_series === m) planned.push({ t: c.from_bs_year && c.from_bs_month ? tFromBs(c.from_bs_year, c.from_bs_month) : months[0], n: 1 })
    const colours = d.yld.filter(r => r.family === fam).map(r => r.colour as string)
    monthsX.forEach((mon, i) => {
      const n = Number(now) + planned.filter(p => p.t <= mon).reduce((s, p) => s + p.n, 0)
      const clicks = avg * n * cIdx(mon) * S.idx('clicks_index', fam, mon)
      for (const c of colours) { const e = eff(fam, c); if (!e) continue; const k = `${fam}|${c}`; const a = B.get(k) || Array(monthsX.length).fill(0); a[i] += clicks / e; B.set(k, a) }
    })
  }
  // ---- stock, pipeline
  const stock = new Map<string, number>(); for (const r of d.stock) { const k = `${r.family}|${r.colour}`; stock.set(k, (stock.get(k) || 0) + Number(r.current_stock)) }
  const arrive = new Map<string, Map<number, number>>(), lines = new Map<string, PipeLine[]>()
  for (const r of d.pipe) { if (!['ordered', 'in_transit'].includes(r.status)) continue; const p = prod.get(r.product_code); if (!p?.family) continue; const k = `${p.family}|${p.colour}`
    const hasMonth = !!(r.expected_bs_year && r.expected_bs_month)
    const t = hasMonth ? Math.max(months[0], tFromBs(r.expected_bs_year, r.expected_bs_month)) : null
    lines.set(k, [...(lines.get(k) || []), { po: (r.po_ref || '').trim(), qty: Number(r.qty), t, status: r.status }])
    if (t == null) continue   // no month yet: not counted until the order has one
    const mp = arrive.get(k) || new Map(); mp.set(t, (mp.get(t) || 0) + Number(r.qty)); arrive.set(k, mp) }
  // ---- blend, advice
  const out: ItemResult[] = []
  for (const [k, it] of items) {
    const a = A.get(k)!, b = B.get(k) ?? null, w = S.num('blend_weight_b_toner', 1, it.family)
    const Fx = method === 'A' || !b ? a : method === 'B' ? b : b.map((v, i) => w * v + (1 - w) * a[i]), F = Fx.slice(0, horizon)
    const arr = arrive.get(k) || new Map<number, number>(), cur = stock.get(k) || 0, sd = sstd(cons.get(k)!)
    const comingBefore = (W: number) => [...arr].filter(([t]) => t < months[0] + W).reduce((s, [, q]) => s + q, 0)
    // order so that stock still stands at the safety level `covers` months after the order arrives: use over (lead + covers), plus safety, less stock and what is already coming
    const adv = (L: number): Advice => { const safety = Math.ceil(z * sd * Math.sqrt(L)), W = L + cov, Wm = L + covMin
      const need = (win: number) => Math.max(0, Math.ceil(demandOver(Fx, win) + safety - (cur + comingBefore(win))))
      return { lead: L, window: W, demand: Math.round(demandOver(Fx, W) * 10) / 10, safety, pip: comingBefore(W), order: need(W), orderMin: need(Wm) } }
    const sea = adv(Lsea), air = adv(Lair); let run = cur, below = '-'
    const opening: number[] = [], arrAt = months.map(mon => arr.get(mon) || 0)
    const proj = months.map((mon, i) => { opening.push(run); run += arrAt[i] - F[i]; if (below === '-' && run < sea.safety) below = label(mon); return run })
    // Rolling order plan. In month m an order is placed when stock would not last the minimum months after it arrives, and it is sized to last the target months.
    // An order placed at the start of month m arrives L months later: mid-way through month m + floor(L) when L has a fraction.
    const plan = (L: number, safety: number): OrderPlan => {
      const land = Math.floor(L), got = Array(monthsX.length + Math.ceil(L + cov) + 2).fill(0), qty: number[] = []
      const known = (i: number) => arr.get(monthsX[0] + i) || 0
      let st = cur
      for (let m = 0; m < horizon; m++) {
        const need = (win: number) => { let dem = 0; for (let i = 0; i < Math.floor(win); i++) dem += Fx[m + i] ?? 0; dem += (win - Math.floor(win)) * (Fx[m + Math.floor(win)] ?? 0)
          let comingIn = 0; for (let i = m; i < m + Math.ceil(win); i++) comingIn += known(i) + got[i]; return Math.max(0, Math.ceil(dem + safety - (st + comingIn))) }
        const q = need(L + covMin) > 0 ? need(L + cov) : 0; qty.push(q); if (q > 0) got[m + land] += q
        st += known(m) + got[m] - Fx[m]
      }
      const first = qty.findIndex(q => q > 0)
      return { qty, total: qty.reduce((s, q) => s + q, 0), next: first < 0 ? null : { k: first, qty: qty[first], arrives: monthsX[first + land] } }
    }
    // ---- what to order today: a small air order covers the gap before a sea order can arrive, the sea order covers the rest
    const landSea = Math.floor(Lsea), landAir = Math.floor(Lair), safe = sea.safety
    const noOrder = (() => { let r = cur; return monthsX.map((m, i) => { r += (arr.get(m) || 0) - Fx[i]; return r }) })()
    let bridge = 0, gapFrom: number | null = null
    for (let i = 0; i < landSea; i++) if (noOrder[i] < safe) { if (gapFrom == null) gapFrom = monthsX[i]; if (i >= landAir) bridge = Math.max(bridge, safe - noOrder[i]) }
    const airQ = Math.ceil(bridge)
    const seaNeed = (win: number) => Math.max(0, Math.ceil(demandOver(Fx, win) + safe - (cur + comingBefore(win) + airQ)))
    const seaQ = seaNeed(Lsea + covMin) > 0 ? seaNeed(Lsea + cov) : 0
    let rr = cur; const closing = monthsX.map((m, i) => { rr += (arr.get(m) || 0) + (i === landAir ? airQ : 0) + (i === landSea ? seaQ : 0) - Fx[i]; return rr })
    // when does stock reach the safety level? months from today, worked out inside the month it happens
    const from = airQ + seaQ > 0 ? landSea : 0; let dip: number | null = null
    for (let i = from; i < monthsX.length; i++) if (closing[i] < safe) { const openI = closing[i] + Fx[i]; dip = i + (Fx[i] > 0 ? Math.max(0, Math.min(1, (openI - safe) / Fx[i])) : 0); break }
    const rec: Rec = { air: airQ, sea: seaQ, total: airQ + seaQ, mode: airQ && seaQ ? 'both' : airQ ? 'air' : seaQ ? 'sea' : 'none', bridge, gapFrom, dip, lastsAfter: dip == null ? null : dip - Lsea, lastsUntil: dip == null ? null : months[0] + Math.floor(dip), closing }
    out.push({ key: k, type: typeOf(it.family), family: it.family, colour: it.colour, label: it.label, names: it.names.join('; ') + (it.old.length ? ` (includes the history of ${it.old.join(', ')})` : ''), stock: cur, pipeline: [...arr.values()].reduce((s, q) => s + q, 0), method: !b ? 'A' : method, hasB: !!b, A: a.slice(0, horizon), B: b ? b.slice(0, horizon) : null, F, sd, sea, air, proj, firstBelow: below,
      hist: cons.get(k)!, opening, arrAt, pipeLines: lines.get(k) || [], plan: { sea: plan(Lsea, sea.safety), air: plan(Lair, air.safety) }, rec, Fx, arrX: monthsX.map(m => arr.get(m) || 0), monthsX })
  }
  out.sort((x, y) => x.family.localeCompare(y.family) || 'KCMY'.indexOf(x.colour) - 'KCMY'.indexOf(y.colour))
  const consumption: Record<string, number[]> = {}; for (const [f, v] of seas) consumption[f] = v
  return { months, items: out, origin, originC, cfg: { z, Lsea, Lair, ratedCov, cov, covMin }, season: { clicks: cs, consumption } }
}

// ---------- reorder status (same words and order as the Stock app) ----------
export type Status = 'now' | 'soon' | 'ok' | 'over' | 'none'
export const STATUS: { key: Status; name: string; color: string; hint: string }[] = [
  { key: 'now', name: 'Order now', color: '#f04438', hint: 'Below safety stock within the air lead time' },
  { key: 'soon', name: 'Order soon', color: '#f79009', hint: 'Stock will not last to arrival plus the minimum cover' },
  { key: 'ok', name: 'OK', color: '#12b76a', hint: 'Covered to arrival plus the minimum cover' },
  { key: 'over', name: 'Overstock', color: '#0ba5ec', hint: 'More than a year of forecast demand in stock' },
  { key: 'none', name: 'No movement', color: '#98a2b3', hint: 'No forecast demand' },
]
export function statusOf(i: ItemResult, Lair: number): Status {
  const total = i.F.reduce((a, b) => a + b, 0)
  const nowWindow = Math.ceil(Lair)
  const below = i.proj.slice(0, nowWindow).some(p => p < i.sea.safety) || (i.stock <= 0 && total > 0.5)
  if (below && total > 0.5) return 'now'
  if (i.sea.orderMin > 0) return 'soon'
  if (total < 0.5) return 'none'
  if (i.stock > total) return 'over'
  return 'ok'
}

// ---------- why an item has its status, in plain words ----------
export function reasonOf(i: ItemResult, r: Result): string {
  const st = statusOf(i, r.cfg.Lair), total = Math.round(i.F.reduce((a, b) => a + b, 0)), nowWindow = Math.ceil(r.cfg.Lair)
  const low = i.proj.slice(0, nowWindow).findIndex(p => p < i.sea.safety)
  const n = (v: number) => Math.round(v).toLocaleString('en-IN')
  if (st === 'now') return i.stock <= 0 && low < 0 ? 'No stock today. The coming orders cover it once they arrive.' : `Stock falls to ${n(i.proj[Math.max(0, low)])} in ${label(r.months[Math.max(0, low)])}, below safety (${i.sea.safety}).`
  if (st === 'soon') return `Stock will not last until a sea order arrives (${r.cfg.Lsea} months) plus ${r.cfg.covMin} months. Order ${n(i.rec.total || i.sea.order)} pieces.`
  if (st === 'none') return 'No use is forecast in 12 months.'
  if (st === 'over') return `${n(i.stock)} in stock, only ${n(total)} expected to be used in 12 months.`
  return `Covered for the ${r.cfg.Lsea}-month sea lead time plus ${r.cfg.covMin} months.`
}

/** pieces to place over the first n months of the plan, the first order month and its arrival */
export function windowOrder(i: ItemResult, mode: 'sea' | 'air', n: number) {
  const q = i.plan[mode].qty.slice(0, n), pieces = q.reduce((a, b) => a + b, 0), first = q.findIndex(x => x > 0)
  return { pieces, first, arrivesAfter: Math.floor(i[mode].lead) }
}
