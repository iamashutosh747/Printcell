// "If we place an order today": one summary for the items on show, not item by item. Same numbers and words feed the window, the PDF and the Excel export.
import { FM, label } from './bs'
import type { ItemResult, Result } from './forecast'

const n0 = (v: number) => Math.round(v).toLocaleString('en-IN')
const n1 = (v: number) => (Math.round(v * 10) / 10).toLocaleString('en-IN', { maximumFractionDigits: 1 })
const pcs = (v: number) => `${n0(v)} ${Math.round(v) === 1 ? 'piece' : 'pieces'}`
const mo = (v: number) => `${n1(v)} ${Math.abs(v - 1) < 0.05 ? 'month' : 'months'}`
const median = (v: number[]) => { const s = [...v].sort((a, b) => a - b); return s.length ? (s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2) : null }

export interface TypeRow { type: string; items: number; ordered: number; air: number; sea: number; total: number }
export interface OrderToday {
  scope: string; generated: string
  items: number; ordered: number; covered: number
  air: number; sea: number; total: number; airItems: number; seaItems: number
  mode: 'none' | 'sea' | 'air' | 'both'
  airArrives: string; seaArrives: string
  /** months of cover after the sea order arrives, over the items ordered */
  shortest: number | null; typical: number | null; beyond: number
  untilShortest: string; untilTypical: string
  headline: string
  byType: TypeRow[]
  figures: [string, string][]
  explain: { title: string; text: string }[]
  settings: [string, string][]
  caveats: string[]
}

/** `at` is the moment the page was opened, so the date on the explanation is the date it was worked out */
export function orderToday(r: Result, items: ItemResult[], scope: string, at = new Date()): OrderToday {
  const { Lsea, Lair, cov, covMin, z } = r.cfg, m0 = r.months[0]
  const ord = items.filter(i => i.rec.total > 0), airI = items.filter(i => i.rec.air > 0), seaI = items.filter(i => i.rec.sea > 0)
  const air = ord.reduce((s, i) => s + i.rec.air, 0), sea = ord.reduce((s, i) => s + i.rec.sea, 0), total = air + sea
  const mode: OrderToday['mode'] = air && sea ? 'both' : air ? 'air' : sea ? 'sea' : 'none'
  const arrive = (L: number) => `${L % 1 ? 'about mid-' : ''}${label(m0 + Math.floor(L))}`
  const seaArrives = arrive(Lsea), airArrives = arrive(Lair)
  const lasts = ord.map(i => i.rec.lastsAfter).filter((x): x is number => x != null), beyond = ord.filter(i => i.rec.lastsAfter == null).length
  const shortest = lasts.length ? Math.min(...lasts) : null, typical = median(lasts)
  const until = (after: number | null) => (after == null ? '' : label(m0 + Math.floor(Lsea + after)))
  const byType: TypeRow[] = ['Toner', 'Developer', 'Drum'].map(t => { const xs = items.filter(i => i.type === t), os = xs.filter(i => i.rec.total > 0); return { type: t, items: xs.length, ordered: os.length, air: os.reduce((s, i) => s + i.rec.air, 0), sea: os.reduce((s, i) => s + i.rec.sea, 0), total: os.reduce((s, i) => s + i.rec.total, 0) } }).filter(t => t.items > 0)
  const covered = items.length - ord.length, worked = r.months.length + Math.ceil(Math.max(Lsea, Lair)) + 1
  const lo = shortest == null ? 0 : Math.max(0, shortest), hi = Math.max(0, typical ?? lo)
  const coverTxt = shortest == null ? '' : Math.abs(hi - lo) < 0.15 ? `, which lasts the ordered items about ${mo(lo)} after the sea order arrives (until ${until(shortest)})` : `, which lasts the ordered items between ${mo(lo)} and ${mo(hi)} after the sea order arrives (until ${until(shortest)} at the earliest)`
  const headline = mode === 'none'
    ? `Nothing needs to be ordered today. Stock and the orders already coming last every item until a sea order could arrive (${mo(Lsea)}) plus at least ${mo(covMin)}.`
    : `Order ${pcs(total)} today across ${ord.length} ${ord.length === 1 ? 'item' : 'items'}: ${mode === 'both' ? `${pcs(air)} by air to bridge the gap, and ${pcs(sea)} by sea` : mode === 'air' ? `${pcs(air)} by air` : `${pcs(sea)} by sea`}${coverTxt}.`
  const figures: [string, string][] = [
    ['Items looked at', `${items.length}`], ['Items to order today', `${ord.length}`], ['Items already covered', `${covered}`],
    ['By air (arrives ' + airArrives + ')', air ? `${pcs(air)} on ${airI.length} ${airI.length === 1 ? 'item' : 'items'}` : 'None'],
    ['By sea (arrives ' + seaArrives + ')', sea ? `${pcs(sea)} on ${seaI.length} ${seaI.length === 1 ? 'item' : 'items'}` : 'None'],
    ['All together', pcs(total)],
    ['Shortest cover after the sea order arrives', shortest == null ? (ord.length ? `more than ${mo(worked - Lsea)}` : 'Not needed') : `${mo(Math.max(0, shortest))}, until ${until(shortest)}`],
    ['Typical cover after the sea order arrives', typical == null ? (ord.length ? 'More than the months worked out' : 'Not needed') : `${mo(Math.max(0, typical))}, until ${until(typical)}`],
  ]
  const explain = [
    { title: 'What this answers', text: `If you placed an order today (${at.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}), how many pieces would you need, by which shipping mode, and how long would they last? It adds up the items shown (${scope}). It is not a list by product: the Order sheet on the Forecast page gives item by item.` },
    { title: 'How the quantity is worked out', text: `For every item: the use expected from today until a sea order arrives (${mo(Lsea)}), plus ${mo(cov)} after it arrives, plus the safety stock, less the stock you hold now and less the orders already on the Pipeline page that arrive in that time. What is left is the quantity to order. An item is only included when its stock and coming orders would not last the sea lead time plus ${mo(covMin)}; the order is then sized to last the full ${mo(cov)}. The pieces on the Order sheet are for the same rule.` },
    { title: 'Why air and sea', text: `Sea takes ${mo(Lsea)} and air takes ${mo(Lair)}. Sea is the normal way to order. If an item would fall below its safety stock before a sea order could land, a small air order covers just that gap (the most it falls short of safety stock in those months), and the sea order covers the rest. Air is only used to bridge a gap. If an item is already short before even an air order could arrive (${mo(Lair)}), no order can prevent that.` },
    { title: 'How long it lasts', text: `With the air and sea orders placed today, stock is worked out month by month: what is held, plus the orders arriving, less the expected use. “Lasts until” is the month stock reaches the safety level again. “Cover after arrival” counts from the day the sea order arrives. The aim is ${mo(cov)} and never less than ${mo(covMin)} (set under Settings).` },
    { title: 'How the expected use is worked out', text: `Toners follow clicks: the average clicks per machine in the last months, times the machines in service, times a seasonal factor for the month, divided by the clicks one toner gives. Developers and drums follow their own issue history with a seasonal factor for the month. Months differ because of those factors: ${seasonLine(r)}` },
    { title: 'Safety stock', text: `Safety stock is ${z} times the usual month-to-month swing in issues, times the square root of the lead time in months. It is rounded up to whole pieces and is held back as the minimum stock.` },
  ]
  const s = r.season.clicks
  const settings: [string, string][] = [['Lead time by sea', mo(Lsea)], ['Lead time by air', mo(Lair)], ['Order to last after arrival', mo(cov)], ['Minimum cover after arrival', mo(covMin)], ['Safety factor (z)', String(z)],
    ['Click seasonality strength', s.ready ? String(s.shrink) : 'off (less than a year of clicks)'], ['Issues complete through', label(r.origin)], ['Clicks complete through', label(r.originC)], ['First forecast month', label(m0)]]
  const caveats = ['Issues for months not yet entered are missing, so stock may be slightly high and orders slightly low.',
    'Only orders on the Pipeline page with an expected month count as coming.',
    `The seasonal pattern comes from about ${s.months} months of clicks, so it is a gentle guide and not a promise. The forecast is a planning figure: past checks put toner forecasts about a third off in a typical month.`,
    'Items with no clicks forecast (toners without a rated yield or machine model) use issue history only.']
  return { scope, generated: at.toISOString(), items: items.length, ordered: ord.length, covered, air, sea, total, airItems: airI.length, seaItems: seaI.length, mode, airArrives, seaArrives, shortest, typical, beyond,
    untilShortest: until(shortest), untilTypical: until(typical), headline, byType, figures, explain, settings, caveats }
}

/** The busiest and quietest months of the year in the click history, in words */
export function seasonLine(r: Result): string {
  const c = r.season.clicks
  if (!c.ready) return 'there is less than a year of clicks, so clicks are treated as the same every month for now.'
  const hi = c.idx.indexOf(Math.max(...c.idx)), lo = c.idx.indexOf(Math.min(...c.idx))
  return `${FM[hi]} is the busiest month for clicks (${Math.round((c.idx[hi] - 1) * 100)}% above an average month) and ${FM[lo]} the quietest (${Math.round((1 - c.idx[lo]) * 100)}% below).`
}
