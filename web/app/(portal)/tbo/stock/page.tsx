'use client'
import { useMemo, useState } from 'react'
import { COLOUR_NAME, INK, Col, Colour, Seg, Table, useApp, num } from '@/components/tbo/ui'
import { Card, HBars, Kpis } from '@/components/dash'
import { trend } from '@/lib/spark'
import { monthlyUse } from '@/lib/tbo/trend'
export default function Stock() {
  const { ds } = useApp(); const [by, setBy] = useState<'product' | 'family'>('product')
  const rows = useMemo(() => {
    if (!ds) return []; const sup = new Map(ds.products.map((p: any) => [p.product_code, p.superseded_note]))
    if (by === 'product') return ds.stock.map((r: any) => ({ ...r, note: sup.get(r.product_code) || '', flag: r.is_negative ? 'Negative' : r.no_movement ? (Number(r.opening) ? 'No movement since opening' : 'No movement') : '' }))
      .sort((a: any, b: any) => a.family.localeCompare(b.family) || a.product_code - b.product_code)
    const m = new Map<string, any>(); for (const r of ds.stock) { const k = r.family + '|' + r.colour; const a = m.get(k) || { family: r.family, colour: r.colour, opening: 0, total_inward: 0, total_outward: 0, current_stock: 0 }; for (const f of ['opening', 'total_inward', 'total_outward', 'current_stock']) a[f] += Number(r[f]); m.set(k, a) }
    return [...m.values()].sort((a, b) => a.family.localeCompare(b.family) || 'KCMY'.indexOf(a.colour) - 'KCMY'.indexOf(b.colour))
  }, [ds, by])
  const neg = rows.filter((r: any) => r.current_stock < 0).length, tot = rows.reduce((s: number, r: any) => s + Number(r.current_stock), 0)
  const use = useMemo(() => (ds ? monthlyUse(ds).slice(-12) : []), [ds])
  const latest = use[use.length - 1]
  const items: any[] = ds?.stock || []
  const onOrder = (() => {
    const open = new Set((ds?.orders || []).filter((o: any) => ['ordered', 'in_transit'].includes(o.status)).map((o: any) => o.id))
    return (ds?.pipe || []).filter((l: any) => open.has(l.order_id)).reduce((s: number, l: any) => s + Number(l.qty), 0)
  })()
  const held = (key: string) => [...items.reduce((m: Map<string, number>, r: any) => m.set(r[key], (m.get(r[key]) ?? 0) + Math.max(0, Number(r.current_stock))), new Map<string, number>())]
    .filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1])
  const cols: Col[] = [...(by === 'product' ? [{ key: 'product_name', label: 'Product', w: true }] : []), { key: 'family', label: 'Family' }, { key: 'colour', label: 'Colour', fmt: (v: string) => <Colour c={v} />, csv: (v: string) => v },
    { key: 'opening', label: 'Opening', n: true, fmt: (v: any) => num(v) }, { key: 'total_inward', label: 'Inward', n: true, fmt: (v: any) => num(v) }, { key: 'total_outward', label: 'Outward', n: true, fmt: (v: any) => num(v) },
    { key: 'current_stock', label: 'Current stock', n: true, fmt: (v: any) => <b className={v < 0 ? 'num-bad' : ''}>{num(v)}</b>, csv: (v: any) => v },
    ...(by === 'product' ? [{ key: 'flag', label: 'Flag', fmt: (v: string) => (v === 'Negative' ? <span className="late-mark">Negative</span> : v ? <span className="note-mark">{v}</span> : ''), csv: (v: string) => v }, { key: 'note', label: 'Superseded' }] : [])]
  return (<><div className="bar"><h1>Stock</h1><Seg label="Group stock" value={by} onChange={setBy} opts={[['product', 'By product'], ['family', 'By family and colour']]} /></div>
    <p className="sum-line"><b>{num(tot)} pieces</b> in {rows.length} {by === 'product' ? 'products' : 'items'}, {neg ? <b className="num-bad">{neg} negative</b> : 'none negative'}. Financial year 2083-84: opening balance plus movements.</p>
    <p className="notice">Mangsir issues are not entered yet, so stock may be a little high.</p>
    {ds && <>
      <Kpis items={[
        { label: 'Pieces in stock', value: num(items.reduce((s, r) => s + Number(r.current_stock), 0)), note: `${items.length} products` },
        { label: latest ? `Used in ${latest.month}` : 'Used last month', value: latest ? num(latest.value) : '–', note: 'pieces', spark: latest ? trend(use, use[0].month) : undefined },
        { label: 'On order', value: num(onOrder), note: 'pieces, not yet received' },
        { label: 'Negative stock', value: items.filter(r => r.is_negative).length, note: 'products to check', tone: items.some(r => r.is_negative) ? 'bad' : undefined },
      ]} />
      <div className="d-cards">
        <Card title="Stock by colour"><HBars rows={held('colour').map(([c, n]) => ({ label: COLOUR_NAME[c] || c, value: n, text: num(n), color: INK[c] }))} /></Card>
        <Card title="Stock by family, largest first"><HBars rows={held('family').slice(0, 8).map(([f, n]) => ({ label: f, value: n, text: num(n) }))} /></Card>
      </div>
    </>}
    {!ds ? <p className="boot">Loading…</p> : <Table cols={cols} rows={rows} name={`stock_${by}`} about={['Stock held today: opening balance of the financial year plus all movements, from the accounting system. Mangsir issues are not entered yet, so stock may be slightly high.', 'Only products marked In report are included; superseded products roll into their family and colour.']} title={by === 'product' ? 'Current stock by product' : 'Current stock by family and colour'} />}</>)
}
