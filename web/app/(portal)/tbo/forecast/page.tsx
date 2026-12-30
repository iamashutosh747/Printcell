'use client'
import { useEffect, useMemo, useState } from 'react'
import { compute, ItemResult, Method, reasonOf, STATUS, Status, statusOf, windowOrder } from '@/lib/tbo/forecast'
import { label, short } from '@/lib/tbo/bs'
import { seasonLine } from '@/lib/tbo/orderToday'
import { forecastWorkbook } from '@/lib/tbo/exportReport'
import OrderTodayDialog from '@/components/tbo/OrderToday'
import { ChartMark, Col, Colour, INK, LineChart, Panel, Seg, Spark, Table, useApp, num } from '@/components/tbo/ui'
const SW = Object.fromEntries(STATUS.map(s => [s.key, s]))
type R = NonNullable<ReturnType<typeof compute>>
const pcs = (n: number) => `${num(n)} ${Math.round(n) === 1 ? 'piece' : 'pieces'}`
const months = (n: number) => `${num(n, 1)} months`

export default function Forecast() {
  const { ds } = useApp(); const [method, setMethod] = useState<Method>('blend'), [mode, setMode] = useState<'sea' | 'air'>('sea'), [type, setType] = useState('Toner'), [pick, setPick] = useState<string>(''), [flt, setFlt] = useState<Status | ''>(''), [sheet, setSheet] = useState(false), [today, setToday] = useState(false), [exp, setExp] = useState(false)
  // links from the Overview and the header search: ?item=<key> opens an item, ?sheet=1 opens the order sheet
  useEffect(() => { const q = new URLSearchParams(location.search), it = q.get('item'); if (it) setPick(it); if (q.get('sheet')) setSheet(true); const h = (e: Event) => setPick((e as CustomEvent).detail.item); window.addEventListener('tbo-open', h); return () => window.removeEventListener('tbo-open', h) }, [])
  const r = useMemo(() => (ds ? compute(ds, method, 12) : null), [ds, method])
  const typed = useMemo(() => (r ? r.items.filter(i => type === 'All' || i.type === type) : []), [r, type])
  const stat = useMemo(() => new Map(typed.map(i => [i.key, statusOf(i, r!.cfg.Lair)])), [typed, r])
  const counts = STATUS.map(s => typed.filter(i => stat.get(i.key) === s.key).length)
  const items = flt ? typed.filter(i => stat.get(i.key) === flt) : typed
  const open = r?.items.find(i => i.key === pick)
  async function exportReport() { if (!r) return; setExp(true); try { await forecastWorkbook(r, typed, type, method) } finally { setExp(false) } }
  const L = mode === 'sea' ? r?.cfg.Lsea : r?.cfg.Lair
  const m6 = r ? r.months.slice(0, 6) : []
  const rows = r ? items.map(i => {
    const nx = i.plan[mode].next, without = i.pipeLines.filter(l => l.t == null).length, lowAt = i.proj.findIndex(p => p < i[mode].safety)
    return { item: i.label, family: i.family, colour: i.colour, type: i.type, status: SW[stat.get(i.key)!].name, why: reasonOf(i, r),
      method: i.hasB && method !== 'A' ? (method === 'B' ? 'Clicks' : 'Blend') : 'History', stock: i.stock, pipeline: i.pipeline, orders: i.pipeLines.length, without,
      use: i.F.slice(0, 6), useTotal: Math.round(i.F.slice(0, 6).reduce((a, b) => a + b, 0)), order: i.rec.total, lowIn: lowAt >= 0 && lowAt < i[mode].lead ? label(r.months[lowAt]) : '', nextQty: nx?.qty ?? 0,
      next: nx ? `${nx.k === 0 ? 'Now' : label(r.months[nx.k])}: ${pcs(nx.qty)}, arrives ${label(nx.arrives)}` : 'None in the next 12 months', nextWhen: nx ? (nx.k === 0 ? 'Now' : label(r.months[nx.k])) : '', nextArr: nx ? label(nx.arrives) : '', key: i.key, i }
  }) : []
  const cols: Col[] = [{ key: 'item', label: 'Item', fmt: (v: string, x: any) => <><b>{v}</b><span className="cell-sub"><Colour c={x.colour} /></span></>, csv: (v: string) => v },
    { key: 'status', label: 'Status', fmt: (v: string, x: any) => <><span className="tag" style={{ ['--s' as any]: STATUS.find(s => s.name === v)!.color }}>{v}</span><span className="cell-sub why-sub">{x.why}</span></>, csv: (v: string, x: any) => `${v}: ${x.why}` },
    { key: 'method', label: 'Method' },
    { key: 'stock', label: 'In stock', n: true, fmt: (v: any) => num(v) },
    { key: 'pipeline', label: 'Coming', n: true, help: 'Open the row for the months', fmt: (v: number, x: any) => <>{num(v)}<span className="cell-sub">{x.orders ? `${x.orders} order line${x.orders === 1 ? '' : 's'}` : 'none ordered'}{x.without ? `, ${x.without} without a month` : ''}</span></>, csv: (v: any) => v },
    { key: 'useTotal', label: r ? `Expected use, ${short(m6[0])} to ${short(m6[5])}` : 'Expected use', n: true, help: 'Hover a bar for its month',
      fmt: (v: number, x: any) => <span className="use"><Spark values={x.use} labels={m6.map(label)} color={INK[x.colour] || 'var(--brand)'} unit=" pcs" /><span><b>{num(v)}</b><small className="cell-sub">in 6 months</small></span></span>, csv: (v: any) => v },
    { key: 'order', label: 'Order today', n: true, help: 'Air bridges a gap, sea is the main order',
      fmt: (v: number, x: any) => { const rc = x.i.rec as ItemResult['rec']; return v > 0 ? <><b className="num-bad">{num(v)}</b><span className="cell-sub">{rc.air ? `${num(rc.air)} by air + ` : ''}{num(rc.sea)} by sea{rc.lastsUntil != null ? `, lasts until ${label(rc.lastsUntil)}` : ''}</span></>
        : <><b>0</b><span className="cell-sub">{x.stock <= 0 && x.pipeline > 0 ? 'none in stock today, the coming orders cover the rest' : x.lowIn ? `nothing more to order, but stock is low from ${x.lowIn} until the coming orders arrive` : `covered for ${months(r!.cfg.Lsea)} plus ${r!.cfg.covMin} months`}</span></> },
      csv: (v: any, x: any) => `${x.i.rec.air} by air, ${x.i.rec.sea} by sea` },
    { key: 'next', label: 'Next order due', help: 'Month, pieces, arrival', fmt: (_: string, x: any) => (x.nextQty ? <><b className={x.nextWhen === 'Now' ? 'num-bad' : ''}>{x.nextWhen}</b><span className="cell-sub">{pcs(x.nextQty)}, arrives {x.nextArr}</span></> : <span className="muted">None in 12 months</span>), csv: (v: string) => v }]
  return (<><div className="bar"><h1>Forecast and order advice</h1>
    <Seg label="Method" value={method} onChange={setMethod} opts={[['A', 'History'], ['B', 'Clicks'], ['blend', 'Blend']]} /><Seg label="Shipping" value={mode} onChange={setMode} opts={[['sea', `Sea, ${r?.cfg.Lsea ?? 5.5} months`], ['air', `Air, ${r?.cfg.Lair ?? 1.5} months`]]} />
    <select aria-label="Item type" value={type} onChange={e => { setType(e.target.value); setFlt('') }}>{['Toner', 'Developer', 'Drum', 'All'].map(x => <option key={x}>{x}</option>)}</select>
    <button className="btn" onClick={() => setToday(true)} disabled={!r}>If we order today</button><button className="btn quiet" onClick={() => setSheet(true)} disabled={!r}>Order sheet</button><button className="btn quiet" onClick={exportReport} disabled={!r || exp} title="Excel with how it is calculated, then every item month by month">{exp ? 'Preparing…' : 'Export report'}</button></div>
    <p className="sum-line">Toners use clicks (B); developers and drums use history (A). Blend follows the weight in Settings. Months are not equal: each month follows the seasonal pattern of the year{r ? ` (${seasonLine(r)})` : ''} Safety stock is {r?.cfg.z} × the monthly variation × √lead time, in pieces.</p>
    {r && <p className="notice">History is complete to {label(r.origin)} and the forecast starts {label(r.months[0])}. Mangsir issues are not entered yet, so stock may be slightly high and orders slightly low. Only orders on the Pipeline page count as coming.</p>}
    {r && <details className="how"><summary>How to read the order columns</summary>
      <p><b>Order today</b> is what to order today so that stock lasts until a sea order could arrive ({months(r.cfg.Lsea)}) and for {months(r.cfg.cov)} after that. An item is flagged when its stock and coming orders would not last the minimum {months(r.cfg.covMin)} after arrival. If an item would run short before a sea order could land, a small <b>air</b> order covers that gap and the <b>sea</b> order covers the rest. “Lasts until” is the month stock reaches the safety level again. <b>0 means you are covered</b>, not that nothing is ever needed.</p>
      <p><b>Next order due</b> looks further ahead, by {mode}. It shows the first month you will need to order and how many pieces, using the forecast and the orders already coming. Open a row (the arrow on the left) for the month-by-month plan. The order sizes and the cover settings are under Settings.</p></details>}
    {!r ? <p className="boot">Loading…</p> : <>
      <NowBanner items={typed} r={r} stat={stat} onPick={setPick} />
      <OrderStrip items={typed} mode={mode} type={type} />
      <div className={`deck ${flt ? 'filtered' : ''}`} role="group" aria-label="Filter by status">{STATUS.map((s, n) => <button key={s.key} className={`sw ${counts[n] ? '' : 'zero'}`} style={{ ['--s' as any]: s.color, ['--n' as any]: n }} aria-pressed={flt === s.key} onClick={() => setFlt(flt === s.key ? '' : s.key)}>
        <i /><span><b>{counts[n]}</b><small>{s.name}</small><small className="muted">{s.hint}</small></span></button>)}</div>
      {flt && <p className="filter-note" role="status">Showing the <b>{items.length}</b> item{items.length === 1 ? '' : 's'} with status <b>{SW[flt].name}</b>: {SW[flt].hint.toLowerCase()}. The reason for each is under its status. <button className="link" onClick={() => setFlt('')}>Show all {typed.length}</button></p>}
      <Table cols={cols} rows={rows} name="forecast_order_advice" about={['One row per item for the type and status on screen, with stock, orders coming, expected use and what to order today.', 'Order today: the pieces so stock lasts until a sea order could arrive plus the target cover after it (Settings). A small air order covers a gap before sea could arrive.', 'Expected use follows clicks for toners and issue history for developers and drums, with a seasonal pattern by month of the year.', 'For the full report with every month, use Export report at the top of the page.']} title="Order advice" onPick={x => setPick(x.key)} expand={x => <Breakdown i={x.i} r={r} mode={mode} />} expandLabel="Show the months for" empty={<><b>No items in this status.</b>Pick another status above.</>} /></>}
    {open && r && <Detail i={open} r={r} mode={mode} onClose={() => setPick('')} />}
    {today && r && <OrderTodayDialog r={r} items={typed} type={type} onClose={() => setToday(false)} />}
    {sheet && r && <OrderSheet r={r} items={typed} type={type} mode={mode} onClose={() => setSheet(false)} />}</>)
}

/** Month by month for one item: what the open row shows */
function Breakdown({ i, r, mode }: { i: ItemResult; r: R; mode: 'sea' | 'air' }) {
  const a = i[mode], plan = i.plan[mode], raw = a.demand + a.safety - i.stock - a.pip
  return (<div className="brk" onClick={e => e.stopPropagation()}>
    <div className="mgrid tw"><table><thead><tr><th>Month by month</th>{r.months.map(m => <th key={m} className="n">{short(m)}</th>)}</tr></thead><tbody>
      <tr><th scope="row">Opening stock</th>{r.months.map((m, k) => <td key={m} className="n">{num(i.opening[k])}</td>)}</tr>
      <tr><th scope="row">Expected use</th>{r.months.map((m, k) => <td key={m} className="n">−{num(i.F[k], 1)}</td>)}</tr>
      <tr><th scope="row">Coming (pipeline)</th>{r.months.map((m, k) => <td key={m} className={'n' + (i.arrAt[k] ? ' arr' : '')}>{i.arrAt[k] ? `+${num(i.arrAt[k])}` : '–'}</td>)}</tr>
      <tr className="sumrow"><th scope="row">Closing stock</th>{r.months.map((m, k) => <td key={m} className={'n' + (i.proj[k] < a.safety ? ' low' : '')}>{num(i.proj[k])}</td>)}</tr>
      <tr><th scope="row">Order to place, by {mode}</th>{r.months.map((m, k) => <td key={m} className={'n' + (plan.qty[k] ? ' ord' : '')}>{plan.qty[k] ? num(plan.qty[k]) : '–'}</td>)}</tr></tbody></table></div>
    <p className="brk-note">Closing stock = opening + coming − expected use, with no new orders. A red figure is below the {num(a.safety)}-piece safety stock. The last row is the order to place that month so that stock lasts {months(r.cfg.cov)} after it arrives, {months(a.lead)} later. It assumes the earlier orders were placed.</p>
    <div className="brk-cols">
      <div><h3>Orders on the way</h3>{i.pipeLines.length ? <table className="mini"><thead><tr><th>PO</th><th>Month</th><th className="n">Pieces</th><th>Status</th></tr></thead><tbody>
        {[...i.pipeLines].sort((x, y) => (x.t ?? 999) - (y.t ?? 999)).map((l, n) => <tr key={n}><td>{l.po || '–'}</td><td>{l.t == null ? <span className="note-mark">no month yet</span> : label(l.t)}</td><td className="n">{num(l.qty)}</td><td>{l.status === 'in_transit' ? 'In transit' : 'Ordered'}</td></tr>)}</tbody></table>
        : <p className="muted">Nothing on the Pipeline page for this item.</p>}
        {i.pipeLines.some(l => l.t == null) && <p className="brk-note">Orders with no month are not counted until you give them one on the Pipeline page.</p>}</div>
      <div><h3>How the order is worked out, by {mode}</h3><dl className="sum">
        <dt>Expected use over {months(a.window)} ({months(a.lead)} to arrive + {months(a.window - a.lead)} after)</dt><dd>{num(a.demand, 1)}</dd><dt>+ Safety stock</dt><dd>{num(a.safety)}</dd><dt>− In stock now</dt><dd>{num(i.stock)}</dd><dt>− Coming within {months(a.window)}</dt><dd>{num(a.pip)}</dd>
        <dt className="tot">= Order for {mode}</dt><dd className="tot">{raw > 0 ? <b className="num-bad">{num(a.order)}</b> : <b>0</b>}</dd></dl>
        {raw <= 0 && <p className="brk-note">Stock and coming orders are enough, with {num(-raw, 1)} to spare.</p>}{i.rec.total > 0 && <p className="brk-note"><b>Order today:</b> {i.rec.air ? `${num(i.rec.air)} by air to bridge the gap, and ` : ''}{num(i.rec.sea)} by sea{i.rec.lastsUntil != null ? `. Stock then lasts until ${label(i.rec.lastsUntil)}, about ${months(Math.max(0, i.rec.lastsAfter ?? 0))} after the sea order arrives.` : '.'}</p>}</div></div></div>)
}

function Detail({ i, r, mode, onClose }: { i: ItemResult; r: R; mode: 'sea' | 'air'; onClose: () => void }) {
  const [cmp, setCmp] = useState(false)
  const ink = INK[i.colour] || 'var(--text)'
  const a = i[mode], plan = i.plan[mode], nx = plan.next
  const marks: ChartMark[] = [...i.arrAt.map((q, k) => (q > 0 ? { i: k, kind: 'arrive' as const } : null)), ...plan.qty.map((q, k) => (q > 0 ? { i: k, kind: 'order' as const } : null))].filter(Boolean) as ChartMark[]
  const placed = plan.qty.map((q, k) => ({ k, q })).filter(x => x.q > 0), lowAt = i.proj.findIndex(p => p < a.safety)
  return (<Panel title={i.label} onClose={onClose} band={INK[i.colour]}>
    <p className="why">{i.names}</p>
    {i.type === 'Toner' && !i.hasB && <p className="notice">No clicks forecast for this toner yet, so it uses history only. Add its rated yield under Settings, Toner yield and coverage, and its machine model under Machine model to toner family.</p>}
    <dl className="facts"><dt>In stock now</dt><dd>{pcs(i.stock)}{i.pipeline ? `, ${num(i.pipeline)} coming` : ''}</dd>
      <dt>Safety stock</dt><dd>{i.sea.safety} by sea, {i.air.safety} by air</dd>
      <dt>Order today</dt><dd>{i.rec.total > 0 ? <><b className="num-bad">{pcs(i.rec.total)}</b>: {i.rec.air ? `${pcs(i.rec.air)} by air to bridge the gap and ` : ''}{pcs(i.rec.sea)} by sea{i.rec.lastsUntil != null ? `, lasts until ${label(i.rec.lastsUntil)} (about ${months(Math.max(0, i.rec.lastsAfter ?? 0))} after arrival)` : ''}</> : <>0: {lowAt >= 0 && lowAt < a.lead ? `nothing more to order, but stock is below safety from ${label(r.months[lowAt])} until the coming orders arrive` : i.stock <= 0 && i.pipeline > 0 ? 'nothing in stock today, but the coming orders cover the next ' + months(r.cfg.Lsea) : `you are covered for ${months(r.cfg.Lsea)} plus ${months(r.cfg.covMin)}`}</>}</dd>
      <dt>Next order due</dt><dd>{nx ? <><b className={nx.k === 0 ? 'num-bad' : ''}>{nx.k === 0 ? 'Now' : label(r.months[nx.k])}</b>: {pcs(nx.qty)}, arrives {label(nx.arrives)}</> : 'None in the next 12 months'}</dd>
      <dt>First below safety</dt><dd>{i.firstBelow === '-' ? 'Not in the next 12 months' : i.firstBelow}</dd></dl>
    <section><h3 className="sub">Projected stock, month by month</h3>
      <LineChart w={520} h={240} labels={r.months.map(short)} tipLabels={r.months.map(label)} unit=" pcs"
        series={[{ name: 'Closing stock', color: ink, values: i.proj }, { name: 'Safety stock', color: 'var(--bad)', dash: true, values: r.months.map(() => a.safety) }, { name: 'Expected use', color: 'var(--faint)', values: i.F.map(v => Math.round(v * 10) / 10) },
          ...(cmp ? [{ name: 'Use by History', color: 'var(--info)', values: i.A.map(v => Math.round(v * 10) / 10) }, ...(i.B ? [{ name: 'Use by Clicks', color: 'var(--ok)', values: i.B.map(v => Math.round(v * 10) / 10) }] : [])] : [])]} marks={marks}
        note={k => (<>{i.arrAt[k] ? <span className="tipnote">{num(i.arrAt[k])} arrive from the pipeline</span> : null}{plan.qty[k] ? <span className="tipnote">Order {num(plan.qty[k])} this month ({mode})</span> : null}{i.proj[k] < a.safety ? <span className="tipnote bad">Below safety stock</span> : null}</>)} />
      <label className="chk"><input type="checkbox" checked={cmp} onChange={e => setCmp(e.target.checked)} /> Compare the methods (adds the use forecast by History and by Clicks)</label>
      {cmp && !i.B && <p className="brk-note">There is no Clicks forecast for this item, so only History is shown.</p>}
      <p className="brk-note">Closing stock assumes no new orders. Hover or touch the chart, or use the left and right arrow keys, to read each month.</p></section>
    <section><h3 className="sub">Stock by month</h3>
      <Table bare cols={[{ key: 'm', label: 'Month' }, { key: 'o', label: 'Opening stock', n: true }, { key: 'u', label: 'Expected use', n: true, fmt: (v: any) => `−${v}` }, ...(cmp ? [{ key: 'ha', label: 'By History', n: true }, ...(i.B ? [{ key: 'hb', label: 'By Clicks', n: true }] : [])] : []), { key: 'c', label: 'Coming', n: true, fmt: (v: number) => (v ? `+${num(v)}` : '–') },
        { key: 'e', label: 'Closing stock', n: true, fmt: (v: number) => <b className={v < a.safety ? 'num-bad' : ''}>{num(v)}</b>, csv: (v: any) => v }]} name={`forecast_${i.key.replace('|', '_')}`}
        rows={r.months.map((m, k) => ({ m: cmp ? short(m) : label(m), o: Math.round(i.opening[k]), u: Math.round(i.F[k] * 10) / 10, ha: Math.round(i.A[k] * 10) / 10, hb: i.B ? Math.round(i.B[k] * 10) / 10 : '', c: i.arrAt[k], e: Math.round(i.proj[k]) }))} />
      <p className="brk-note">Closing = opening + coming − expected use. It assumes no new orders beyond those already coming. Red is below the {num(a.safety)}-piece safety stock.</p></section>
    <section><h3 className="sub">Projected orders, by {mode}</h3>
      {placed.length ? <><Table bare cols={[{ key: 'm', label: 'Order in' }, { key: 'q', label: 'Pieces', n: true }, { key: 'a', label: 'Arrives' }]} name={`orders_${i.key.replace('|', '_')}`} rows={placed.map(x => ({ m: x.k === 0 ? `${label(r.months[0])} (now)` : label(r.months[x.k]), q: x.q, a: label(r.months[0] + x.k + Math.floor(a.lead)) }))} />
        <p className="brk-note">{pcs(plan.total)} in total over the next 12 months. Each order is sized to last {months(r.cfg.cov)} after it arrives, {months(a.lead)} after it is placed, and assumes the earlier ones were placed.</p></>
        : <p className="muted">No order is needed in the next 12 months: stock and the orders already coming cover the forecast.</p>}</section>
  </Panel>)
}

/** The items to order today: how much, by what mode, and how long it lasts */
function NowBanner({ items, r, stat, onPick }: { items: ItemResult[]; r: R; stat: Map<string, Status>; onPick: (k: string) => void }) {
  const RANK: Record<string, number> = { now: 0, soon: 1 }
  const ord = items.filter(i => i.rec.total > 0).sort((a, b) => (RANK[stat.get(a.key)!] ?? 2) - (RANK[stat.get(b.key)!] ?? 2) || b.rec.total - a.rec.total)
  const low = items.filter(i => stat.get(i.key) === 'now' && i.rec.total === 0)
  if (!ord.length && !low.length) return null
  return (<section className="cost" aria-label="Items to order today"><h2>{ord.length ? `${ord.length} ${ord.length === 1 ? 'item needs' : 'items need'} an order right now` : 'Nothing needs ordering today'}</h2>
    {ord.length > 0 && <ul className="now-list">{ord.map(i => { const rc = i.rec; const st = stat.get(i.key); return (<li key={i.key}><button className="link" onClick={() => onPick(i.key)}><b>{i.label}</b></button>
      : order <b className="num-bad">{pcs(rc.total)}</b> ({rc.air ? `${num(rc.air)} by air + ` : ''}{num(rc.sea)} by sea){rc.lastsUntil != null ? <>, lasts until {label(rc.lastsUntil)}, about {months(Math.max(0, rc.lastsAfter ?? 0))} after the sea order arrives</> : ''}{st === 'now' ? <span className="tag" style={{ ['--s' as any]: '#f04438', marginLeft: 8 }}>Order now</span> : null}</li>) })}</ul>}
    {low.length > 0 && <p className="brk-note" style={{ marginTop: 10 }}>Running low, but the orders already on the way cover {low.length === 1 ? 'it' : 'them'}, so no new order: {low.map((i, n) => <span key={i.key}>{n ? ', ' : ''}<button className="link" onClick={() => onPick(i.key)}>{i.label}</button></span>)}.</p>}
    <p className="brk-note">Quantities are sized so stock lasts {months(r.cfg.cov)} after the sea order arrives, and an item is only listed when it would not last {months(r.cfg.covMin)} after arrival. Open <b>If we order today</b> for the total and how it is worked out.</p></section>)
}

/** Pieces to order now and over the next 3 and 6 months, for the items on show */
function OrderStrip({ items, mode, type }: { items: ItemResult[]; mode: 'sea' | 'air'; type: string }) {
  const win = [{ n: 1, name: 'Order now' }, { n: 3, name: 'Next 3 months' }, { n: 6, name: 'Next 6 months' }].map(w => {
    const hit = items.filter(i => windowOrder(i, mode, w.n).pieces > 0)
    return { ...w, items: hit.length, pieces: hit.reduce((a, i) => a + windowOrder(i, mode, w.n).pieces, 0) }
  })
  return (<section className="cost" aria-label={`Orders to place by ${mode}`}><h2>Orders to place, by {mode}</h2>
    <div className="cost-grid">{win.map(w => <div key={w.n} className={'cost-tile' + (w.pieces ? '' : ' none')}><small>{w.name}</small><b>{num(w.pieces)}<span> {w.pieces === 1 ? 'piece' : 'pieces'}</span></b>
      <span>{w.pieces ? `${w.items} item${w.items === 1 ? '' : 's'} to order` : 'nothing to order'}</span></div>)}</div>
    <p className="brk-note">{type === 'All' ? 'All items' : `${type}s`}, ordered by {mode}. These are the pieces the plan says to order in that time so stock is back at the safety level when each order arrives. Open <b>Order sheet</b> for the item-by-item list.</p></section>)
}

/** The order sheet: what to order, by shipping mode, ready to print or send */
function OrderSheet({ r, items, type, mode, onClose }: { r: R; items: ItemResult[]; type: string; mode: 'sea' | 'air'; onClose: () => void }) {
  const [m, setM] = useState<'sea' | 'air'>(mode), [n, setN] = useState(6)
  const build = (md: 'sea' | 'air') => items.map(i => ({ i, o: windowOrder(i, md, n) })).filter(x => x.o.pieces > 0).map(({ i, o }) =>
    ({ item: i.label, colour: i.colour, first: o.first === 0 ? 'Now' : label(r.months[o.first]), pieces: o.pieces, arrives: label(r.months[0] + o.first + o.arrivesAfter), key: i.key }))
  const rows = build(m), pieces = rows.reduce((a, x) => a + x.pieces, 0), when = n === 1 ? 'now' : `over the next ${n} months`
  const cols: Col[] = [{ key: 'item', label: 'Item', fmt: (v: string, x: any) => <><b>{v}</b><span className="cell-sub"><Colour c={x.colour} /></span></>, csv: (v: string) => v }, { key: 'first', label: 'First order in' }, { key: 'pieces', label: 'Pieces', n: true, fmt: (v: any) => num(v) }, { key: 'arrives', label: 'First arrives' }]
  const esc = (v: any) => String(v ?? '').replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' } as any)[c])
  function print() {
    const w = window.open('', '_blank'); if (!w) return
    const body = rows.map(x => `<tr><td>${esc(x.item)}</td><td>${esc(x.first)}</td><td class="n">${num(x.pieces)}</td><td>${esc(x.arrives)}</td></tr>`).join('')
    w.document.write(`<!doctype html><meta charset="utf-8"><title>Order sheet</title><style>body{font:14px/1.4 system-ui,sans-serif;margin:24px;color:#1d2024}h1{font-size:20px;margin:0 0 4px}p{margin:0 0 14px;color:#555a62}table{border-collapse:collapse;width:100%}th,td{border-bottom:1px solid #ccc;padding:6px 8px;text-align:left}th{font-size:12px;color:#555a62}.n{text-align:right}tfoot td{font-weight:700;border-top:2px solid #1d2024}</style><h1>Order sheet: ${m === 'sea' ? 'by sea' : 'by air'}</h1><p>${esc(type === 'All' ? 'All items' : type + 's')}, to order ${esc(when)}. The forecast starts ${esc(label(r.months[0]))}.</p><table><thead><tr><th>Item</th><th>First order in</th><th class="n">Pieces</th><th>First arrives</th></tr></thead><tbody>${body}</tbody><tfoot><tr><td>Total</td><td></td><td class="n">${num(pieces)}</td><td></td></tr></tfoot></table>`)
    w.document.close(); w.focus(); setTimeout(() => w.print(), 300)
  }
  function excel() {
    import('xlsx').then(X => { const wb = X.utils.book_new(); for (const md of ['sea', 'air'] as const) X.utils.book_append_sheet(wb, X.utils.aoa_to_sheet([['Item', 'Colour', 'First order in', 'Pieces', 'First arrives'], ...build(md).map(x => [x.item, x.colour, x.first, x.pieces, x.arrives])]), md === 'sea' ? 'By sea' : 'By air'); X.writeFile(wb, `order_sheet_${n === 1 ? 'now' : n + 'm'}.xlsx`) })
  }
  return (<Panel title="Order sheet" onClose={onClose}>
    <div className="bar-inline"><Seg label="Shipping" value={m} onChange={setM} opts={[['sea', 'By sea'], ['air', 'By air']]} /><Seg label="Order" value={String(n) as any} onChange={(v: any) => setN(Number(v))} opts={[['1', 'Now'], ['3', 'Next 3 months'], ['6', 'Next 6 months']]} /></div>
    <p className="brk-note">{type === 'All' ? 'All items' : `${type}s`} to order {when}, {m === 'sea' ? 'by sea' : 'by air'}. Change the item type at the top of the page. “First order in” is when the first order is due; pieces are the total for the time chosen.</p>
    <div className="bar-inline"><button className="btn" onClick={print} disabled={!rows.length}>Print</button><button className="btn quiet" onClick={excel}>Excel, sea and air</button></div>
    {rows.length ? <><Table cols={cols} rows={rows} name={`order_sheet_${m}`} search={false} sum={`${rows.length} item${rows.length === 1 ? '' : 's'}`} total={{ pieces: num(pieces) }} />
      <p className="brk-note"><b>{num(pieces)} pieces in total.</b></p></>
      : <p className="empty"><b>Nothing to order {when}, {m === 'sea' ? 'by sea' : 'by air'}.</b>Stock and the orders already coming cover the forecast for this time.</p>}
  </Panel>)
}
