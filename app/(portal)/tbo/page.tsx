'use client'
import { useMemo, useState } from 'react'
import Link from 'next/link'
import { compute, ItemResult, STATUS, Status, statusOf } from '@/lib/tbo/forecast'
import { FM, fmOf, label, short, tFromBs } from '@/lib/tbo/bs'
import { Bars, Col, COLOUR_NAME, INK, LineChart, Seg, Table, useApp, num } from '@/components/tbo/ui'
import { Icon } from '@/components/tbo/icons'
import OrderTodayDialog from '@/components/tbo/OrderToday'
const SW = Object.fromEntries(STATUS.map(s => [s.key, s]))
const RANK: Record<Status, number> = { now: 0, soon: 1, ok: 2, over: 3, none: 4 }
const pct = (a: number, b: number) => (b > 0 ? Math.round(((a - b) / b) * 100) : null)
const mo = (n: number) => `${num(n, 1)} month${Math.abs(n - 1) < 0.05 ? '' : 's'}`

export default function Overview() {
  const { ds } = useApp(); const [type, setType] = useState('Toner'), [per, setPer] = useState<'month' | 'quarter'>('month'), [mode, setMode] = useState<'sea' | 'air'>('sea'), [today, setToday] = useState(false)
  const r = useMemo(() => (ds ? compute(ds, 'blend', 12) : null), [ds])
  const typed = useMemo(() => (r ? r.items.filter(i => type === 'All' || i.type === type) : []), [r, type])
  const stat = useMemo(() => new Map(typed.map(i => [i.key, statusOf(i, r!.cfg.Lair)])), [typed, r])
  const orders = useMemo(() => (ds ? ds.orders.filter((o: any) => ['ordered', 'in_transit'].includes(o.status)) : []), [ds])
  if (!ds || !r) return <><div className="bar"><h1>Overview</h1></div><p className="boot">Loading…</p></>

  // ---- the four figures at the top
  const stock = typed.reduce((s, i) => s + i.stock, 0), coming = typed.reduce((s, i) => s + i.pipeline, 0)
  const use6 = typed.reduce((s, i) => s + i.F.slice(0, 6).reduce((a, b) => a + b, 0), 0) / 6, cover = use6 > 0 ? stock / use6 : null
  const toOrder = typed.filter(i => i.rec.total > 0), need = toOrder.length, now = toOrder.filter(i => stat.get(i.key) === 'now').length, soon = need - now
  const last = typed.reduce((s, i) => s + (i.hist[r.origin] || 0), 0), prev = typed.reduce((s, i) => s + (i.hist[r.origin - 1] || 0), 0), change = pct(last, prev)

  // ---- consumption (what was used) and forecast (what is expected), one line each
  const t0 = 0, tEnd = r.months[r.months.length - 1], n = tEnd - t0 + 1
  const actual = Array.from({ length: n }, (_, k) => (k <= r.origin ? typed.reduce((s, i) => s + (i.hist[k] || 0), 0) : null))
  const fc = Array.from({ length: n }, (_, k) => { const m = k - r.months[0]; return m >= 0 ? typed.reduce((s, i) => s + (i.F[m] || 0), 0) : k === r.origin ? actual[k] : null })
  const tl = (k: number) => label(t0 + k)
  const quarter = (k: number) => Math.floor((t0 + k) / 3), qName = (q: number) => `Q${(q % 4) + 1} ${(2082 + Math.floor(q / 4)) % 100}-${(2083 + Math.floor(q / 4)) % 100}`
  const quarters = [...new Set(Array.from({ length: n }, (_, k) => quarter(k)))]
  const qAct = quarters.map(q => { const ks = Array.from({ length: n }, (_, k) => k).filter(k => quarter(k) === q); return ks.every(k => k <= r.origin) ? ks.reduce((s, k) => s + (actual[k] || 0), 0) : null })
  const qFc = quarters.map((q, qi) => { const ks = Array.from({ length: n }, (_, k) => k).filter(k => quarter(k) === q); if (ks.every(k => k <= r.origin)) return qi > 0 && qAct[qi] != null && qAct[qi + 1] == null ? qAct[qi] : null; return ks.reduce((s, k) => s + (k <= r.origin ? (actual[k] || 0) : (fc[k] || 0)), 0) })
  const chart = per === 'month'
    ? { labels: Array.from({ length: n }, (_, k) => short(t0 + k)), tips: Array.from({ length: n }, (_, k) => tl(k)), a: actual, f: fc }
    : { labels: quarters.map(qName), tips: quarters.map(q => `${qName(q)}: ${FM[(q * 3) % 12]} to ${FM[(q * 3 + 2) % 12]}`), a: qAct, f: qFc }

  // ---- orders arriving, next six months
  const arr6 = r.months.slice(0, 6).map((m, k) => typed.reduce((s, i) => s + i.arrAt[k], 0))

  // ---- who needs attention
  const urgent = [...typed].sort((a, b) => RANK[stat.get(a.key)!] - RANK[stat.get(b.key)!] || (a.stock / Math.max(0.1, a.F[0])) - (b.stock / Math.max(0.1, b.F[0]))).filter(i => stat.get(i.key) !== 'none').slice(0, 6)
  const nextOrders = typed.filter(i => i.plan[mode].next).sort((a, b) => a.plan[mode].next!.k - b.plan[mode].next!.k || b.plan[mode].next!.qty - a.plan[mode].next!.qty).slice(0, 12)

  // ---- the orders table
  const nm = (c: number) => { const p = ds.products.find((x: any) => x.product_code === c); return p?.display_name || p?.product_name || String(c) }
  const rows = orders.map((o: any) => { const ls = ds.pipe.filter((l: any) => l.order_id === o.id); return { id: o.id, po: o.po_ref || `Order ${o.id}`, items: ls.slice(0, 2).map((l: any) => nm(l.product_code)).join(', ') + (ls.length > 2 ? ` and ${ls.length - 2} more` : ''), n: ls.length, pieces: ls.reduce((s: number, l: any) => s + Number(l.qty), 0),
    t: o.expected_bs_year && o.expected_bs_month ? tFromBs(o.expected_bs_year, o.expected_bs_month) : 999, month: o.expected_bs_year && o.expected_bs_month ? `${FM[(o.expected_bs_month - 4 + 12) % 12]} ${o.expected_bs_year}` : '', ship: o.shipping, status: o.status } }).sort((a: any, b: any) => a.t - b.t)
  const ST_COL: Record<string, string> = { ordered: '#f79009', in_transit: '#0ba5ec' }
  const cols: Col[] = [{ key: 'po', label: 'Order', fmt: (v: string, x: any) => <b>{v}</b>, csv: (v: string) => v }, { key: 'items', label: 'Items', w: true, fmt: (v: string, x: any) => <>{v || <span className="muted">No items yet</span>}<span className="cell-sub">{x.n} item{x.n === 1 ? '' : 's'}</span></>, csv: (v: string) => v },
    { key: 'pieces', label: 'Pieces', n: true, fmt: (v: any) => num(v) }, { key: 'month', label: 'Expected', fmt: (v: string) => (v ? v : <span className="late-mark">Set the month</span>), csv: (v: string) => v },
    { key: 'ship', label: 'Shipping', fmt: (v: string) => ({ sea: 'Sea', air: 'Air' } as any)[v] || '', csv: (v: string) => v }, { key: 'status', label: 'Status', fmt: (v: string) => <span className="tag" style={{ ['--s' as any]: ST_COL[v] }}>{v === 'in_transit' ? 'In transit' : 'Ordered'}</span>, csv: (v: string) => v }]

  return (<><div className="bar"><h1>Overview</h1>
    <select aria-label="Item type" value={type} onChange={e => setType(e.target.value)}>{['Toner', 'Developer', 'Drum', 'All'].map(x => <option key={x}>{x}</option>)}</select>
    <button className="btn" onClick={() => setToday(true)}>If we order today</button><Link href="/tbo/forecast?sheet=1" className="btn quiet">Order sheet</Link></div>
    {today && <OrderTodayDialog r={r} items={typed} type={type} onClose={() => setToday(false)} />}
    <p className="sum-line">{type === 'All' ? 'All items' : `${type}s`}: <b>{num(stock)} pieces</b> in stock across {typed.length} items. History is complete to {label(r.origin)}; the forecast starts {label(r.months[0])}.</p>

    <section className="kpis" aria-label="Key figures">
      <div className="kpi"><div className="kpi-top"><span className="kpi-ic"><Icon name="stock" size={24} /></span><div><h3>In stock</h3><p>On the shelf today</p></div></div>
        <div className="kpi-val"><b>{num(stock)}<small>pieces</small></b>{cover != null && <span className={'delta ' + (cover >= r.cfg.Lsea ? 'ok' : cover >= r.cfg.Lair ? 'warn' : 'bad')} title={`At the expected use of the next 6 months. The sea lead time is ${mo(r.cfg.Lsea)}.`}>{mo(cover)} of use</span>}</div></div>
      <div className="kpi"><div className="kpi-top"><span className={'kpi-ic ' + (now ? 'bad' : need ? 'warn' : 'ok')}><Icon name="alert" size={24} /></span><div><h3>To order</h3><p>Order now or Order soon</p></div></div>
        <div className="kpi-val"><b>{need}<small>{need === 1 ? 'item' : 'items'}</small></b><span className={'delta ' + (now ? 'bad' : need ? 'warn' : 'ok')}>{now ? `${now} order now` : need ? `${soon} order soon` : 'All covered'}</span></div></div>
      <div className="kpi"><div className="kpi-top"><span className="kpi-ic"><Icon name="pipeline" size={24} /></span><div><h3>Coming</h3><p>On order, not yet received</p></div></div>
        <div className="kpi-val"><b>{num(coming)}<small>pieces</small></b><span className="delta">{orders.length} open order{orders.length === 1 ? '' : 's'}</span></div></div>
      <div className="kpi"><div className="kpi-top"><span className="kpi-ic"><Icon name="consumption" size={24} /></span><div><h3>Used last month</h3><p>{label(r.origin)}, less returns</p></div></div>
        <div className="kpi-val"><b>{num(last)}<small>pieces</small></b>{change != null && <span className="delta" title={`${label(r.origin - 1)}: ${num(prev)}`}><Icon name={change >= 0 ? 'arrowup' : 'arrowdown'} />{Math.abs(change)}% on the month before</span>}</div></div>
    </section>

    <div className="ov-grid"><div>
      <section className="card" aria-label="Consumption and forecast"><div className="card-head"><div><h2>Consumption and forecast</h2><p>Pieces used each {per === 'month' ? 'month' : 'quarter'}, and what is expected. {FM[fmOf(r.origin + 1) - 1]} {label(r.origin + 1).split(' ')[1]} issues are not entered yet.</p></div>
        <Seg label="Period" value={per} onChange={setPer} opts={[['month', 'Monthly'], ['quarter', 'Quarterly']]} /></div>
        <LineChart w={760} h={300} labels={chart.labels} tipLabels={chart.tips} unit=" pcs" series={[{ name: 'Used', color: 'var(--brand)', values: chart.a, area: true }, { name: 'Forecast', color: 'var(--ok)', dash: true, values: chart.f }]} /></section>
      <section className="card" aria-label="Next orders to place"><div className="card-head"><div><h2>Next orders to place</h2><p>The first order each item needs, by {mode}, in the order they fall due.</p></div>
        <div className="bar-inline"><Seg label="Shipping" value={mode} onChange={setMode} opts={[['sea', 'Sea'], ['air', 'Air']]} /><Arrows target="carousel-next" /></div></div>
        {nextOrders.length ? <div className="carousel" id="carousel-next" tabIndex={0} aria-label="Items with an order due">{nextOrders.map(i => <NextCard key={i.key} i={i} mode={mode} r={r} />)}</div> : <p className="muted">No order is due in the next 12 months by {mode}. Stock and the orders already coming cover the forecast.</p>}</section>
    </div><div>
      <section className="card" aria-label="Orders arriving"><div className="card-head"><div><h2>Orders arriving</h2><p>Pieces on order, by expected month</p></div></div>
        {arr6.some(v => v > 0) ? <Bars w={420} h={220} labels={r.months.slice(0, 6).map(short)} values={arr6} unit=" pcs" /> : <p className="muted">Nothing is due in the next 6 months. Orders with no month are not counted: give them one on the Pipeline page.</p>}</section>
      <section className="card" aria-label="Needs attention"><div className="card-head"><div><h2>Needs attention</h2><p>Lowest cover first</p></div><Link href="/tbo/forecast" className="link">All items</Link></div>
        {urgent.length ? <div className="watch">{urgent.map(i => { const s = stat.get(i.key)!; return (<Link key={i.key} href={`/tbo/forecast?item=${encodeURIComponent(i.key)}`}><span className="av" style={{ ['--s' as any]: INK[i.colour] }} aria-hidden="true" />
          <span className="mid"><h3>{i.label}</h3><p>{COLOUR_NAME[i.colour] || i.colour} · {num(i.stock)} in stock{i.pipeline ? `, ${num(i.pipeline)} coming` : ''}{i.rec.total > 0 ? ` · order ${num(i.rec.total)}${i.rec.air ? ` (${num(i.rec.air)} by air)` : ''}` : ''}</p></span>
          <span className="end"><span className="tag" style={{ ['--s' as any]: SW[s].color }}>{SW[s].name}</span></span></Link>) })}</div> : <p className="muted">Nothing needs attention.</p>}</section>
    </div></div>

    <Table cols={cols} rows={rows} name="open_orders" about={['Open orders (ordered or in transit) with their items, pieces and expected month, as entered on the Pipeline page.']} title="Orders on the way" sum={`${rows.length} open order${rows.length === 1 ? '' : 's'}`} extra={<Link href="/tbo/pipeline" className="btn quiet small">Open Pipeline</Link>} empty={<><b>No open orders.</b>Add one on the Pipeline page.</>} />
  </>)
}

function Arrows({ target }: { target: string }) {
  const by = (d: number) => document.getElementById(target)?.scrollBy({ left: d * 316, behavior: 'smooth' })
  return <div className="arrows"><button className="icon-btn bordered" style={{ width: 36, height: 36 }} aria-label="Earlier" onClick={() => by(-1)}><Icon name="chevleft" size={16} /></button><button className="icon-btn bordered" style={{ width: 36, height: 36 }} aria-label="Later" onClick={() => by(1)}><Icon name="chevright" size={16} /></button></div>
}

function NextCard({ i, mode, r }: { i: ItemResult; mode: 'sea' | 'air'; r: NonNullable<ReturnType<typeof compute>> }) {
  const nx = i.plan[mode].next!, when = nx.k === 0 ? 'Now' : label(r.months[nx.k])
  return (<div className="ncard"><div className="ncard-top"><span className="av" style={{ ['--s' as any]: INK[i.colour] }} aria-hidden="true" /><div><h3>{i.label}</h3><p>{COLOUR_NAME[i.colour] || i.colour}</p></div><div className="big">{num(nx.qty)}<small>{nx.qty === 1 ? 'piece' : 'pieces'}</small></div></div>
    <p><b>Order {nx.k === 0 ? 'now' : `in ${when}`}</b>, arrives {label(nx.arrives)}.</p>
    <div className="ncard-btns"><Link className="btn" href={`/tbo/forecast?item=${encodeURIComponent(i.key)}`}>Open item</Link><Link className="btn quiet" href="/tbo/forecast?sheet=1">Order sheet</Link></div></div>)
}
