'use client'
import { useState } from 'react'
import { FM, bsMonth, bsYear, label } from '@/lib/tbo/bs'
import { buildPipelineTemplate, PIPE_STATUS } from '@/lib/tbo/pipelineTemplate'
import { Col, Table, useApp, num } from '@/components/tbo/ui'
const FIX: Record<string, string> = { ashad: 'Ashadh', mangshir: 'Mangsir' }
const FMI = new Map(FM.map((m, i) => [m.toLowerCase(), i]))
const serialToIso = (n: number) => new Date(Date.UTC(1899, 11, 30) + Math.round(n) * 86400000).toISOString().slice(0, 10)
export const itemNames = (products: any[]) => {
  const order = 'KCMY'; const seen = new Set<string>(), out: string[] = []
  for (const p of [...products].filter(p => p.in_scope && !p.merged_into).sort((a, b) => (a.family || '').localeCompare(b.family || '') || order.indexOf(a.colour) - order.indexOf(b.colour) || (a.display_name || '').localeCompare(b.display_name || ''))) { const n = p.display_name || p.product_name; if (!seen.has(n)) { seen.add(n); out.push(n) } }
  return out
}
export async function downloadTemplate(products: any[]) {
  const months = Array.from({ length: 24 }, (_, i) => label(16 + i)); const buf = await buildPipelineTemplate(itemNames(products), months)
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })); a.download = 'pipeline_import_template.xlsx'; a.click()
}
type Line = { row: number; product: string; code?: number; qty?: number; po: string; ordered: string; month: string; by?: number; bm?: number; status: string; notes: string; problem: string; dup: boolean }
export default function ImportPipeline() {
  const { sb, ds, reload, toast } = useApp(); const [lines, setLines] = useState<Line[] | null>(null), [msg, setMsg] = useState(''), [busy, setBusy] = useState(false), [file, setFile] = useState('')
  async function pick(f?: File) {
    setMsg(''); setLines(null); if (!f || !ds) return; setFile(f.name)
    try {
      const X = await import('xlsx'); const wb = X.read(await f.arrayBuffer(), { type: 'array' }); const ws = wb.Sheets['Pipeline'] || wb.Sheets[wb.SheetNames[0]]
      const grid = X.utils.sheet_to_json<any[]>(ws, { header: 1, defval: null, raw: true }) as any[][]
      const hi = grid.findIndex(r => r.some(c => String(c ?? '').trim() === 'Product') && r.some(c => String(c ?? '').trim() === 'Quantity')); if (hi < 0) throw new Error('Could not find the headings Product and Quantity. Use the template from the Pipeline page.')
      const head = grid[hi].map(c => String(c ?? '').trim()), col = (n: string) => head.indexOf(n)
      const byName = new Map<string, any>(); for (const p of [...ds.products].filter(p => p.in_scope && !p.merged_into).sort((a, b) => a.product_code - b.product_code)) { const k = (p.display_name || p.product_name).trim().toLowerCase(); if (!byName.has(k)) byName.set(k, p) }
      const have = new Set(ds.pipe.filter((p: any) => ['ordered', 'in_transit'].includes(p.status)).map((p: any) => [p.product_code, Number(p.qty), (p.po_ref || '').trim().toLowerCase(), p.expected_bs_year, p.expected_bs_month].join('|')))
      const out: Line[] = []
      grid.slice(hi + 1).forEach((r, i) => {
        const cell = (n: string) => (col(n) < 0 ? null : r[col(n)]); const product = String(cell('Product') ?? '').trim(); const qraw = cell('Quantity')
        const emptyQty = qraw === null || qraw === '' || (typeof qraw === 'string' && !qraw.trim())
        const touched = ['PO or reference', 'Ordered on', 'Expected month', 'Status', 'Notes'].some(n => { const v = cell(n); return v !== null && v !== undefined && String(v).trim() !== '' })
        if (emptyQty && !touched) return   // an item left as listed: nothing ordered, so nothing to import
        const L: Line = { row: hi + i + 2, product, po: String(cell('PO or reference') ?? '').trim(), ordered: '', month: String(cell('Expected month') ?? '').trim(), status: 'ordered', notes: String(cell('Notes') ?? '').trim(), problem: '', dup: false }
        const p = byName.get(product.toLowerCase()); if (!p) L.problem = product ? `"${product}" is not an item in the report` : 'Product is empty'; else L.code = p.product_code
        const q = Number(qraw); if (!L.problem) { if (!Number.isFinite(q) || q <= 0 || !Number.isInteger(q)) L.problem = 'Quantity must be a whole number above 0'; else L.qty = q }
        const d = cell('Ordered on'); if (d !== null && d !== '') { if (typeof d === 'number') L.ordered = serialToIso(d); else if (/^\d{4}-\d{2}-\d{2}/.test(String(d))) L.ordered = String(d).slice(0, 10); else if (!L.problem) L.problem = 'Ordered on must be a date, e.g. 2026-11-30' }
        if (!L.problem) { const mm = /^([A-Za-z]+)\s+(\d{4})$/.exec(L.month); if (!L.month) L.problem = 'Expected month is empty'; else if (!mm) L.problem = 'Expected month must look like "Mangsir 2083"'; else { const idx = FMI.get((FIX[mm[1].toLowerCase()] || mm[1]).toLowerCase()); if (idx === undefined) L.problem = `Unknown month "${mm[1]}"`; else { L.bm = ((idx + 3) % 12) + 1; L.by = Number(mm[2]); if (L.by < 2082 || L.by > 2095) L.problem = 'Year looks wrong' } } }
        const st = String(cell('Status') ?? '').trim(); if (st) { const f = PIPE_STATUS.find(s => s[0].toLowerCase() === st.toLowerCase()); if (!f && !L.problem) L.problem = `Status must be Ordered or In transit`; else if (f) L.status = f[1] }
        if (!L.problem && have.has([L.code, L.qty, L.po.toLowerCase(), L.by, L.bm].join('|'))) L.dup = true
        out.push(L)
      })
      if (!out.length) throw new Error('The sheet has no order lines.')
      setLines(out)
    } catch (e: any) { setMsg(e.message || String(e)) }
  }
  const ok = (lines || []).filter(l => !l.problem && !l.dup)
  async function save() {
    setBusy(true); setMsg('')
    try {
      // lines with the same PO, month, status and order date become one order
      const groups = new Map<string, Line[]>(); for (const l of ok) { const k = [l.po.toLowerCase(), l.by, l.bm, l.status, l.ordered].join('|'); groups.set(k, [...(groups.get(k) || []), l]) }
      const orderIds: number[] = []; let n = 0
      for (const g of groups.values()) {
        const h = g[0]; const o = await sb.from('digital_tbo_orders').insert({ po_ref: h.po || null, order_date: h.ordered || null, expected_bs_year: h.by, expected_bs_month: h.bm, status: h.status }).select('id').single(); if (o.error) throw o.error
        orderIds.push(o.data.id)
        const r = await sb.from('digital_tbo_pipeline').insert(g.map(l => ({ order_id: o.data.id, product_code: l.code, qty: l.qty, notes: l.notes || null }))); if (r.error) throw r.error
        n += g.length
      }
      toast(`Imported ${n} item${n === 1 ? '' : 's'} in ${orderIds.length} order${orderIds.length === 1 ? '' : 's'} from ${file}`, async () => { await sb.from('digital_tbo_orders').delete().in('id', orderIds); reload() })
      setLines(null); reload()
    } catch (e: any) { setMsg(e.message || String(e)) } setBusy(false)
  }
  const cols: Col[] = [{ key: 'row', label: 'Row' }, { key: 'product', label: 'Product', w: true }, { key: 'qty', label: 'Quantity', n: true, fmt: (v: any) => num(v) }, { key: 'po', label: 'PO or reference' }, { key: 'month', label: 'Expected' },
    { key: 'problem', label: 'Check', fmt: (v: string, r: Line) => (v ? <span className="late-mark">{v}</span> : r.dup ? <span className="note-mark">Already in the pipeline, skipped</span> : <span className="tag" style={{ ['--s' as any]: '#12b76a' }}>Ready</span>), csv: (v: string, r: Line) => v || (r.dup ? 'Already in the pipeline' : 'Ready') }]
  return (<section className="sheet"><div className="sheet-head"><h2>Import from Excel</h2><span className="sum">Fill the template, then import it. Lines with the same PO and month become one order. Lines already in the pipeline are skipped.</span>
      <div className="push"><button className="btn quiet small" onClick={() => ds && downloadTemplate(ds.products)} disabled={!ds}>Download template</button></div></div>
    <div className="add"><div><label htmlFor="pfile">Excel file</label><input id="pfile" type="file" accept=".xlsx,.xls" onChange={e => { pick(e.target.files?.[0]); e.target.value = '' }} /></div></div>
    {msg && <p className="error-box" style={{ margin: '0 18px 14px' }}>{msg}</p>}
    {lines && <div><p className="sum-line" style={{ margin: '0 18px 10px' }}><b>{ok.length} of {lines.length} lines are ready</b> to import from {file}.{lines.some(l => l.problem) && ' Fix the lines marked below in the sheet and import again, or import the ready lines now.'}</p>
      <Table bare cols={cols} rows={lines} name="pipeline_import_preview" />
      <div className="add"><button className="btn" onClick={save} disabled={busy || !ok.length}>{busy ? 'Importing…' : `Import ${ok.length} line${ok.length === 1 ? '' : 's'}`}</button><button className="btn quiet" onClick={() => setLines(null)} disabled={busy}>Cancel</button></div></div>}</section>)
}
