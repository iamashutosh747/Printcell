'use client'
import { useMemo, useState } from 'react'
import { FM, bsMonth, bsYear, label, short, tFromBs } from '@/lib/tbo/bs'
import { compute } from '@/lib/tbo/forecast'
import { Col, Field, Panel, Seg, Table, canEdit, useApp, num } from '@/components/tbo/ui'
import { Card, HBars, Kpis } from '@/components/dash'
import ImportPipeline from '@/components/tbo/ImportPipeline'
const ST: [string, string][] = [['ordered', 'Ordered'], ['in_transit', 'In transit'], ['received', 'Received'], ['cancelled', 'Cancelled']]
const SHIP: [string, string][] = [['', 'Not set'], ['sea', 'Sea'], ['air', 'Air']]
const STAT_COLOR: Record<string, string> = { ordered: '#f79009', in_transit: '#0ba5ec', received: '#12b76a', cancelled: '#98a2b3' }
const mlabel = (y?: number | null, m?: number | null) => (y && m ? `${FM[(m - 4 + 12) % 12]} ${y}` : '')
const MONTHS = Array.from({ length: 30 }, (_, i) => 12 + i)   // Shrawan 2083 onward
export default function Pipeline() {
  const { sb, role, ds, reload, toast } = useApp(); const ed = canEdit(role)
  const [by, setBy] = useState<'orders' | 'months'>('orders'), [view, setView] = useState<'open' | 'all'>('open'), [open, setOpen] = useState<number | null>(null), [msg, setMsg] = useState('')
  const [q, setQ] = useState({ product: '', qty: '', to: 'new' })
  const products = useMemo(() => (ds?.products || []).filter((p: any) => p.in_scope && !p.merged_into), [ds])
  const name = (c: number) => { const p = ds?.products.find((x: any) => x.product_code === c); return p?.display_name || p?.product_name || String(c) }
  const orders = useMemo(() => (ds?.orders || []).map((o: any) => {
    const lines = (ds?.pipe || []).filter((l: any) => l.order_id === o.id)
    return { ...o, n_items: lines.length, qty_total: lines.reduce((s: number, l: any) => s + Number(l.qty), 0), items: lines.slice(0, 3).map((l: any) => name(l.product_code)).join(', ') + (lines.length > 3 ? ` and ${lines.length - 3} more` : ''), month: mlabel(o.expected_bs_year, o.expected_bs_month) }
  }).sort((a: any, b: any) => b.id - a.id), [ds]) // eslint-disable-line
  const isOpen = (o: any) => ['ordered', 'in_transit'].includes(o.status)
  const shown = orders.filter((o: any) => view === 'all' || isOpen(o)), openOrders = orders.filter(isOpen)
  const pieces = (list: any[]) => list.reduce((s: number, o: any) => s + o.qty_total, 0)
  const byMonth = [...openOrders.reduce((m: Map<number, [string, number]>, o: any) => {
    const t = o.expected_bs_year && o.expected_bs_month ? tFromBs(o.expected_bs_year, o.expected_bs_month) : 1e9
    return m.set(t, [o.month || 'No month set', (m.get(t)?.[1] ?? 0) + o.qty_total])
  }, new Map<number, [string, number]>())].sort((a, b) => a[0] - b[0])
  async function quickAdd() {
    setMsg(''); let id = q.to === 'new' ? 0 : Number(q.to)
    if (q.to === 'new') { const r = await sb.from('digital_tbo_orders').insert({ status: 'ordered' }).select('id').single(); if (r.error) return setMsg(r.error.message); id = r.data.id }
    const { error } = await sb.from('digital_tbo_pipeline').insert({ order_id: id, product_code: Number(q.product), qty: Number(q.qty) }); if (error) return setMsg(error.message)
    toast(q.to === 'new' ? `Started order ${id}. Add the month and PO here.` : `Added to order ${id}`); setQ({ product: '', qty: '', to: q.to === 'new' ? String(id) : q.to }); reload(); setOpen(id)
  }
  const cols: Col[] = [{ key: 'id', label: 'Order', fmt: (_: any, o: any) => <><b>{o.po_ref || 'No PO yet'}</b><span className="cell-sub">Order {o.id}</span></>, csv: (_: any, o: any) => o.po_ref || `Order ${o.id}` },
    { key: 'items', label: 'Items', w: true, fmt: (v: string, o: any) => <>{v || <span className="muted">No items yet</span>}<span className="cell-sub">{o.n_items} item{o.n_items === 1 ? '' : 's'}</span></> },
    { key: 'qty_total', label: 'Pieces', n: true, fmt: (v: any) => num(v) },
    { key: 'month', label: 'Expected', fmt: (v: string, o: any) => (v ? v : isOpen(o) ? <span className="late-mark">Set the month</span> : ''), csv: (v: string) => v },
    { key: 'shipping', label: 'Shipping', fmt: (v: string) => ({ sea: 'Sea', air: 'Air' } as any)[v] || '', csv: (v: string) => v },
    { key: 'status', label: 'Status', fmt: (v: string) => <span className="tag" style={{ ['--s' as any]: STAT_COLOR[v] }}>{ST.find(s => s[0] === v)?.[1]}</span>, csv: (v: string) => v },
    { key: 'order_date', label: 'Ordered (AD)' }, { key: 'notes', label: 'Notes' }]
  const lineCols: Col[] = [{ key: 'order_id', label: 'Order' }, { key: 'po_ref', label: 'PO or reference' }, { key: 'product_code', label: 'Product', w: true, fmt: (v: number) => name(v), csv: (v: number) => String(name(v)) }, { key: 'qty', label: 'Quantity', n: true, fmt: (v: any) => num(v) },
    { key: 'em', label: 'Expected', fmt: (_: any, r: any) => mlabel(r.expected_bs_year, r.expected_bs_month), csv: (_: any, r: any) => mlabel(r.expected_bs_year, r.expected_bs_month) }, { key: 'status', label: 'Status', fmt: (v: string) => ST.find(s => s[0] === v)?.[1], csv: (v: string) => v }]
  const cur = orders.find((o: any) => o.id === open)
  return (<><div className="bar"><h1>Pipeline</h1><Seg label="Show" value={by} onChange={setBy} opts={[['orders', 'By order'], ['months', 'By arrival month']]} />{by === 'orders' && <Seg label="Which orders" value={view} onChange={setView} opts={[['open', `Open (${openOrders.length})`], ['all', `All (${orders.length})`]]} />}</div>
    <p className="sum-line">Stock that is ordered but not yet received, grouped by order. Open an order to set its PO, expected month, shipping and status, or to change its items. Open orders count towards projected stock in the month they are expected; an order with no month yet is not counted.</p>
    {msg && <p className="error-box">{msg}</p>}
    {ds && by === 'months' && <ByMonth onOpen={id => setOpen(id)} />}
    {ed && <ImportPipeline />}
    {ds && <>
      <Kpis items={[
        { label: 'Open orders', value: openOrders.length },
        { label: 'Pieces on order', value: num(pieces(openOrders)) },
        { label: 'In transit', value: num(pieces(openOrders.filter((o: any) => o.status === 'in_transit'))), note: 'pieces' },
        { label: 'No month set', value: openOrders.filter((o: any) => !o.month).length, note: 'open orders, left out of the forecast', tone: openOrders.some((o: any) => !o.month) ? 'warn' : undefined },
      ]} />
      {byMonth.length > 0 && <div className="d-cards"><Card title="Pieces by expected month" wide><HBars rows={byMonth.map(([, [label, n]]) => ({ label, value: n, text: num(n) }))} /></Card></div>}
    </>}
    {ed && <section className="sheet"><div className="sheet-head"><h2>Add an item to an order</h2><span className="sum">It goes into a new order, or an order you pick. Open the order afterwards to add the month and PO.</span></div><div className="add">
      <Field label="Product"><select value={q.product} onChange={e => setQ({ ...q, product: e.target.value })} style={{ width: 260 }}><option value="">Choose a product</option>{products.map((p: any) => <option key={p.product_code} value={p.product_code}>{p.display_name || p.product_name}</option>)}</select></Field>
      <Field label="Quantity"><input type="number" min="1" style={{ width: 100 }} value={q.qty} onChange={e => setQ({ ...q, qty: e.target.value })} /></Field>
      <Field label="Add to"><select value={q.to} onChange={e => setQ({ ...q, to: e.target.value })} style={{ width: 280 }}><option value="new">A new order</option>{openOrders.map((o: any) => <option key={o.id} value={o.id}>{`Order ${o.id}${o.po_ref ? ' · ' + o.po_ref : ''}${o.month ? ' · ' + o.month : ''} · ${o.n_items} item${o.n_items === 1 ? '' : 's'}`}</option>)}</select></Field>
      <button className="btn" disabled={!q.product || !q.qty} onClick={quickAdd}>Add item</button></div></section>}
    {!ds ? <p className="boot">Loading…</p> : by === 'orders' && <Table cols={cols} rows={shown} name="orders" about={['Stock that is ordered but not yet received, grouped by order, as entered on the Pipeline page.', 'Open orders count towards projected stock in the month they are expected. An order with no expected month is not counted.']} title="Orders" onPick={o => setOpen(o.id)} empty={<><b>{view === 'open' ? 'No open orders.' : 'No orders yet.'}</b>{ed ? 'Add an item above, or import a filled Excel sheet.' : 'An editor can add orders.'}</>} />}
    {ds && by === 'orders' && <details style={{ margin: '4px 0 16px' }}><summary className="link" style={{ cursor: 'pointer' }}>All order lines ({ds.pipe.length}), to filter or export</summary><div style={{ marginTop: 10 }}><Table cols={lineCols} rows={[...ds.pipe].sort((a: any, b: any) => b.id - a.id)} name="order_lines" title="Order lines" onPick={l => setOpen(l.order_id)} /></div></details>}
    {cur && <OrderPanel o={cur} products={products} name={name} ed={ed} onClose={() => setOpen(null)} />}</>)
}
function OrderPanel({ o, products, name, ed, onClose }: { o: any; products: any[]; name: (c: number) => string; ed: boolean; onClose: () => void }) {
  const { sb, ds, reload, toast } = useApp(); const [msg, setMsg] = useState('')
  const start = { po: o.po_ref || '', date: o.order_date || '', ym: o.expected_bs_year && o.expected_bs_month ? `${o.expected_bs_year}-${o.expected_bs_month}` : '', ship: o.shipping || '', status: o.status as string, notes: o.notes || '' }
  const [f, setF] = useState(start), [add, setAdd] = useState({ product: '', qty: '' })
  const lines = (ds?.pipe || []).filter((l: any) => l.order_id === o.id).sort((a: any, b: any) => a.id - b.id)
  const changed = JSON.stringify(f) !== JSON.stringify(start)
  const monthOpts = [...MONTHS.map(t => ({ v: `${bsYear(t)}-${bsMonth(t)}`, l: `${FM[t % 12]} ${bsYear(t)}` }))]
  if (f.ym && !monthOpts.some(m => m.v === f.ym)) { const [y, m] = f.ym.split('-').map(Number); monthOpts.unshift({ v: f.ym, l: mlabel(y, m) }) }
  async function saveOrder(patch?: Partial<typeof f>) {
    const n = { ...f, ...(patch || {}) }; const [y, m] = n.ym ? n.ym.split('-').map(Number) : [null, null]
    const row = { po_ref: n.po.trim() || null, order_date: n.date || null, expected_bs_year: y, expected_bs_month: m, shipping: n.ship || null, status: n.status, notes: n.notes.trim() || null }
    const before = { po_ref: o.po_ref ?? null, order_date: o.order_date ?? null, expected_bs_year: o.expected_bs_year ?? null, expected_bs_month: o.expected_bs_month ?? null, shipping: o.shipping ?? null, status: o.status, notes: o.notes ?? null }
    const { error } = await sb.from('digital_tbo_orders').update(row).eq('id', o.id); if (error) return setMsg(error.message); setMsg('')
    toast(`Order ${o.id} saved`, async () => { await sb.from('digital_tbo_orders').update(before).eq('id', o.id); reload() }); reload()
  }
  async function setQty(l: any, v: string) { const n = Number(v); if (!Number.isInteger(n) || n <= 0 || n === Number(l.qty)) return; const { error } = await sb.from('digital_tbo_pipeline').update({ qty: n, updated_at: new Date().toISOString() }).eq('id', l.id); if (error) return setMsg(error.message); setMsg(''); toast(`${name(l.product_code)} is now ${n}`, async () => { await sb.from('digital_tbo_pipeline').update({ qty: l.qty }).eq('id', l.id); reload() }); reload() }
  async function delLine(l: any) { if (!confirm(`Remove ${name(l.product_code)} from this order?`)) return; const { error } = await sb.from('digital_tbo_pipeline').delete().eq('id', l.id); if (error) return setMsg(error.message); toast('Item removed'); reload() }
  async function addLine() { const { error } = await sb.from('digital_tbo_pipeline').insert({ order_id: o.id, product_code: Number(add.product), qty: Number(add.qty) }); if (error) return setMsg(error.message); setMsg(''); setAdd({ product: '', qty: '' }); toast('Item added'); reload() }
  async function delOrder() { if (!confirm(`Delete order ${o.id} and all ${lines.length} of its items? This cannot be undone.`)) return; const { error } = await sb.from('digital_tbo_orders').delete().eq('id', o.id); if (error) return setMsg(error.message); toast(`Order ${o.id} deleted`); reload(); onClose() }
  const total = lines.reduce((s: number, l: any) => s + Number(l.qty), 0)
  return (<Panel title={o.po_ref ? `Order ${o.id} · ${o.po_ref}` : `Order ${o.id}`} onClose={onClose}>
    {msg && <p className="error-box">{msg}</p>}
    {!(o.expected_bs_year && o.expected_bs_month) && ['ordered', 'in_transit'].includes(o.status) && <p className="notice">This order has no expected month, so the forecast does not count it as coming yet. Choose the month it should arrive.</p>}
    <div className="add" style={{ padding: 0 }}>
      <Field label="PO or reference"><input disabled={!ed} value={f.po} onChange={e => setF({ ...f, po: e.target.value })} style={{ width: 190 }} /></Field>
      <Field label="Expected month (BS)"><select disabled={!ed} value={f.ym} onChange={e => setF({ ...f, ym: e.target.value })}><option value="">Not set</option>{monthOpts.map(m => <option key={m.v} value={m.v}>{m.l}</option>)}</select></Field>
      <Field label="Shipping"><select disabled={!ed} value={f.ship} onChange={e => setF({ ...f, ship: e.target.value })}>{SHIP.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
      <Field label="Status"><select disabled={!ed} value={f.status} onChange={e => setF({ ...f, status: e.target.value })}>{ST.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
      <Field label="Ordered on (AD)"><input type="date" disabled={!ed} value={f.date} onChange={e => setF({ ...f, date: e.target.value })} /></Field>
      <Field label="Notes"><input disabled={!ed} value={f.notes} onChange={e => setF({ ...f, notes: e.target.value })} style={{ width: 260 }} /></Field>
    </div>
    {ed && <div className="add" style={{ padding: 0 }}><button className="btn" disabled={!changed} onClick={() => saveOrder()}>Save order</button>
      {['ordered', 'in_transit'].includes(o.status) && !changed && <button className="btn quiet" onClick={() => saveOrder({ status: 'received' })}>Mark received</button>}</div>}
    <h3>Items ({lines.length}) · {num(total)} pieces</h3>
    <Table bare name={`order_${o.id}_items`} cols={[{ key: 'product_code', label: 'Product', w: true, fmt: (v: number) => name(v), csv: (v: number) => String(name(v)) },
      { key: 'qty', label: 'Quantity', n: true, fmt: (v: any, l: any) => (ed ? <input type="number" min="1" aria-label={`Quantity of ${name(l.product_code)}`} defaultValue={v} style={{ width: 90 }} onBlur={e => setQty(l, e.target.value)} /> : num(v)), csv: (v: any) => v },
      ...(ed ? [{ key: 'x', label: '', fmt: (_: any, l: any) => <button className="link danger" onClick={() => delLine(l)}>Remove</button>, csv: () => '' }] : [])]} rows={lines} empty={<><b>No items yet.</b>Add the first below.</>} />
    {ed && <div><h3>Add an item</h3><div className="add" style={{ padding: 0 }}>
      <Field label="Product"><select value={add.product} onChange={e => setAdd({ ...add, product: e.target.value })} style={{ width: 230 }}><option value="">Choose a product</option>{products.map((p: any) => <option key={p.product_code} value={p.product_code}>{p.display_name || p.product_name}</option>)}</select></Field>
      <Field label="Quantity"><input type="number" min="1" style={{ width: 90 }} value={add.qty} onChange={e => setAdd({ ...add, qty: e.target.value })} /></Field>
      <button className="btn" disabled={!add.product || !add.qty} onClick={addLine}>Add item</button></div></div>}
    {ed && <div><button className="btn quiet danger" onClick={delOrder}>Delete order</button></div>}
  </Panel>)
}

/** Open orders laid out by the month they are expected: items down the side, months across. Click a month to see its orders. */
function ByMonth({ onOpen }: { onOpen: (id: number) => void }) {
  const { ds } = useApp(); const [mon, setMon] = useState<number | 'none' | null>(null)
  const r = useMemo(() => (ds ? compute(ds, 'blend', 12) : null), [ds])
  const data = useMemo(() => {
    if (!ds || !r) return null
    const prod = new Map<number, any>(ds.products.map((p: any) => [p.product_code, p])), ord = new Map<number, any>(ds.orders.map((o: any) => [o.id, o]))
    const lines = ds.pipe.filter((l: any) => ['ordered', 'in_transit'].includes(l.status)).map((l: any) => { const p = prod.get(l.product_code), o = ord.get(l.order_id)
      return { id: l.id, order_id: l.order_id, po: (l.po_ref || o?.po_ref || '').trim(), qty: Number(l.qty), status: l.status as string, ship: o?.shipping as string | undefined, key: p?.family ? `${p.family}|${p.colour}` : `p${l.product_code}`, name: p?.display_name || p?.product_name || String(l.product_code),
        t: l.expected_bs_year && l.expected_bs_month ? tFromBs(l.expected_bs_year, l.expected_bs_month) : null } })
    const cols = [...new Set(lines.filter(l => l.t != null).map(l => l.t as number))].sort((a, b) => a - b), noMonth = lines.some(l => l.t == null)
    const label_ = new Map(r.items.map(i => [i.key, i.label])), order = new Map(r.items.map((i, n) => [i.key, n]))
    const keys = [...new Set(lines.map(l => l.key))].sort((a, b) => (order.get(a) ?? 9999) - (order.get(b) ?? 9999))
    return { lines, cols, noMonth, keys, label: (k: string) => label_.get(k) || lines.find(l => l.key === k)?.name || k }
  }, [ds, r])
  if (!data || !r) return <p className="boot">Loading…</p>
  const { lines, cols, noMonth, keys } = data, at = (k: string, t: number | null) => lines.filter(l => l.key === k && l.t === t).reduce((a, l) => a + l.qty, 0)
  const colTotal = (t: number | null) => lines.filter(l => l.t === t).reduce((a, l) => a + l.qty, 0), all = lines.reduce((a, l) => a + l.qty, 0)
  const shown = mon == null ? [] : lines.filter(l => (mon === 'none' ? l.t == null : l.t === mon)).sort((a, b) => a.name.localeCompare(b.name))
  if (!lines.length) return <section className="sheet"><div className="empty"><b>No open orders.</b>Add an item above, or import a filled Excel sheet.</div></section>
  return (<section className="sheet" aria-label="Pipeline by arrival month"><div className="sheet-head"><h2>Pipeline by arrival month</h2><span className="sum">{num(all)} pieces on order across {keys.length} items. Click a month to see its orders.</span></div>
    <div className="tw"><table className="pm"><thead><tr><th>Item</th>{cols.map(t => <th key={t} className="n"><button className="mon" aria-pressed={mon === t} onClick={() => setMon(mon === t ? null : t)}>{short(t)}{t < r.months[0] && <small className="late-mark">past</small>}</button></th>)}
      {noMonth && <th className="n"><button className="mon" aria-pressed={mon === 'none'} onClick={() => setMon(mon === 'none' ? null : 'none')}>No month<small className="note-mark">not counted</small></button></th>}<th className="n">Total</th></tr></thead>
      <tbody>{keys.map(k => <tr key={k}><td><b>{data.label(k)}</b></td>{cols.map(t => <td key={t} className={'n' + (mon === t ? ' sel' : '')}>{at(k, t) ? num(at(k, t)) : <span className="muted">–</span>}</td>)}{noMonth && <td className={'n' + (mon === 'none' ? ' sel' : '')}>{at(k, null) ? num(at(k, null)) : <span className="muted">–</span>}</td>}<td className="n"><b>{num(lines.filter(l => l.key === k).reduce((a, l) => a + l.qty, 0))}</b></td></tr>)}</tbody>
      <tfoot><tr><td>Total</td>{cols.map(t => <td key={t} className="n">{num(colTotal(t))}</td>)}{noMonth && <td className="n">{num(colTotal(null))}</td>}<td className="n">{num(all)}</td></tr></tfoot></table></div>
    {mon != null && <div className="pm-detail"><h3>{mon === 'none' ? 'Orders with no month yet' : `Orders expected in ${label(mon)}`}</h3>{mon === 'none' && <p className="brk-note">These are not counted as coming until you give each order a month.</p>}
      <table className="mini"><thead><tr><th>Order</th><th>Item</th><th className="n">Pieces</th><th>Shipping</th><th>Status</th><th /></tr></thead><tbody>{shown.map(l => <tr key={l.id}><td>{l.po || `Order ${l.order_id}`}</td><td>{l.name}</td><td className="n">{num(l.qty)}</td><td>{l.ship === 'sea' ? 'Sea' : l.ship === 'air' ? 'Air' : '–'}</td><td>{l.status === 'in_transit' ? 'In transit' : 'Ordered'}</td><td><button className="link" onClick={() => onOpen(l.order_id)}>Open order</button></td></tr>)}</tbody></table></div>}</section>)
}
