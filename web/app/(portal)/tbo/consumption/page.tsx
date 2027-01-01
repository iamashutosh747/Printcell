'use client'
import { useMemo, useState } from 'react'
import { FM, FYS, parseCut, tOf } from '@/lib/tbo/bs'
import { Bars, Col, Colour, Seg, Table, useApp, num } from '@/components/tbo/ui'
import { Kpis } from '@/components/dash'
import { trend } from '@/lib/spark'
import { monthlyUse } from '@/lib/tbo/trend'
export default function Consumption() {
  const { ds } = useApp(); const [fy, setFy] = useState('2083-84'), [type, setType] = useState('All'), [fam, setFam] = useState('All'), [col, setCol] = useState('All'), [by, setBy] = useState<'product' | 'family'>('product')
  const cut = useMemo(() => parseCut(ds?.set.find((s: any) => s.setting_key === 'consumption_complete_through')?.value_text, tOf('2083-84', 3)), [ds])
  const prods = useMemo(() => (ds?.products || []).filter((p: any) => p.in_scope && !p.merged_into), [ds])
  const fams = useMemo(() => ['All', ...[...new Set<string>(prods.map((p: any) => p.family))].sort()], [prods])
  const rows = useMemo(() => {
    if (!ds) return []; const ok = (p: any) => (type === 'All' || p.item_type === type) && (fam === 'All' || p.family === fam) && (col === 'All' || p.colour === col)
    const key = (p: any) => (by === 'product' ? String(p.product_code) : p.family + '|' + p.colour)
    const grp = new Map<string, any>(); const byCode = new Map<number, any>(prods.map((p: any) => [p.product_code, p]))
    for (const p of prods) if (ok(p) && !grp.has(key(p))) grp.set(key(p), { code: by === 'product' ? p.product_code : '', name: by === 'product' ? (p.display_name || p.product_name) : '', family: p.family, colour: p.colour, ...Object.fromEntries(FM.map(m => [m, 0])), Total: 0 })
    for (const r of ds.monthly.filter((r: any) => r.fiscal_year === fy)) { const p = byCode.get(r.product_code); if (!p || !ok(p)) continue; const g = grp.get(key(p)); if (!g) continue; g[FM[r.fiscal_month - 1]] += Number(r.consumption); g.Total += Number(r.consumption) }
    return [...grp.values()].sort((a, b) => a.family.localeCompare(b.family) || String(a.code).localeCompare(String(b.code)))
  }, [ds, prods, fy, type, fam, col, by])
  const totals: any = {}; for (const m of [...FM, 'Total']) totals[m] = num(rows.reduce((s: number, r: any) => s + r[m], 0))
  totals[by === 'product' ? 'name' : 'family'] = 'Total'
  const mTot = FM.map(m => rows.reduce((s: number, r: any) => s + r[m], 0)), t0 = tOf(fy, 1), partial = (i: number) => t0 + i > cut
  const cols: Col[] = [...(by === 'product' ? [{ key: 'name', label: 'Product', w: true }] : []), { key: 'family', label: 'Family' }, { key: 'colour', label: 'Colour', fmt: (v: string) => <Colour c={v} />, csv: (v: string) => v },
    ...FM.map((m, i) => ({ key: m, label: m + (partial(i) ? '*' : ''), n: true, fmt: (v: any) => num(v) })), { key: 'Total', label: 'Total', n: true, fmt: (v: any) => <b>{num(v)}</b>, csv: (v: any) => v }]
  const use = useMemo(() => (ds ? monthlyUse(ds).slice(-12) : []), [ds])
  const latest = use[use.length - 1], sum = (l: typeof use) => l.reduce((s, x) => s + x.value, 0)
  const sinceUse = use[0] ? `${use[0].month}` : ''
  const sel = (label: string, v: string, f: (x: string) => void, o: string[]) => <div><label>{label}</label><select value={v} onChange={e => f(e.target.value)}>{o.map(x => <option key={x}>{x}</option>)}</select></div>
  return (<><div className="bar"><h1>Consumption</h1><Seg label="Group rows" value={by} onChange={setBy} opts={[['product', 'By product'], ['family', 'By family and colour']]} /></div>
    <p className="sum-line">Pieces issued to customers (SC and II) less returns (SR and IIR), by Nepali month in fiscal order. A * marks a month that is not complete or not entered yet.</p>
    <div className="filters">{sel('Financial year', fy, setFy, FYS.slice(0, 2))}{sel('Type', type, setType, ['All', 'Toner', 'Developer', 'Drum'])}{sel('Family', fam, setFam, fams)}{sel('Colour', col, setCol, ['All', 'K', 'C', 'M', 'Y', 'Any', 'C/M/Y'])}</div>
    {!ds ? <p className="boot">Loading…</p> : <>
      {latest && <Kpis items={[
        { label: `Used in ${latest.month}`, value: num(latest.value), note: 'pieces, last finished month', spark: trend(use, sinceUse) },
        { label: 'Average per month', value: num(sum(use) / use.length), note: `over ${use.length} months` },
        { label: 'Last 3 months', value: num(sum(use.slice(-3))), note: use.length >= 6 ? `${num(sum(use.slice(-6, -3)))} in the 3 before` : 'pieces' },
      ]} />}
      <section className="sheet"><div className="sheet-head"><h2>Monthly total, {fy}</h2><span className="sum">{num(rows.reduce((s: number, r: any) => s + r.Total, 0))} pieces</span></div><div className="sheet-body"><Bars labels={FM.map(m => m.slice(0, 3))} values={mTot} partial={FM.map((_, i) => partial(i))} /></div></section>
      <Table cols={cols} rows={rows} name={`consumption_${fy}_${by}`} about={['Pieces issued to customers (SC and II) less returns (SR and IIR), by Nepali month in fiscal order, from the accounting system.', 'A month marked * is not complete or not entered yet. Voucher types count as set under Settings, Source mapping.']} total={totals} title="Consumption by month" /></>}</>)
}
