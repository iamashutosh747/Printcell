'use client'
import { useState } from 'react'
import { FM, bsYear } from '@/lib/tbo/bs'
import { Col, Table, num, useApp } from '@/components/tbo/ui'
import { buildClicksTemplate } from '@/lib/tbo/clicksTemplate'
type Agg = { machine_series: string; bs_year: number; bs_month: number; clicks_total: number; machines_read: number; new_machines: number; new_machine_clicks: number }
const FIX: Record<string, string> = { ashad: 'Ashadh', mangshir: 'Mangsir' }
const MONTHS = new Map(FM.map((m, i) => [m.toLowerCase(), i]))
const mlabel = (y: number, m: number) => `${FM[(m - 4 + 12) % 12]} ${y}`

/** Reads the monthly meter sheet in the browser and keeps only totals per machine model and month. Customer names never leave this page. */
export default function UploadSheet() {
  const { sb, ds, reload, toast } = useApp()
  const [res, setRes] = useState<{ agg: Agg[]; rows: number; negative: number; badMonth: string[]; noFamily: string[]; file: string } | null>(null), [msg, setMsg] = useState(''), [busy, setBusy] = useState(false)
  async function pick(f: File | undefined) {
    setMsg(''); setRes(null); if (!f) return
    try {
      const X = await import('xlsx'); const wb = X.read(await f.arrayBuffer(), { type: 'array' }); const ws = wb.Sheets[wb.SheetNames[0]]
      const grid = X.utils.sheet_to_json<any[]>(ws, { header: 1, defval: null }) as any[][]
      const hi = grid.findIndex(r => r.some(c => String(c).trim() === 'Month') && r.some(c => String(c).trim() === 'Month Click'))
      if (hi < 0) throw new Error('Could not find the header row. The sheet needs the columns Month, FY, Product, Start Count, End Count and Month Click.')
      const head = grid[hi].map(c => String(c ?? '').trim()), col = (n: string) => head.indexOf(n)
      const need = ['Month', 'FY', 'Product', 'Start Count', 'Month Click']; const miss = need.filter(n => col(n) < 0); if (miss.length) throw new Error(`Missing column: ${miss.join(', ')}.`)
      const m = new Map<string, Agg>(); let rows = 0, negative = 0; const badMonth = new Set<string>()
      for (const r of grid.slice(hi + 1)) {
        const mon = String(r[col('Month')] ?? '').trim(); if (!mon) continue
        const idx = MONTHS.get((FIX[mon.toLowerCase()] || mon).toLowerCase()); const fy = String(r[col('FY')] ?? '').trim(), machine = String(r[col('Product')] ?? '').trim()
        if (idx === undefined || !/^\d{4}-\d{2}$/.test(fy) || !machine) { badMonth.add(`${mon} ${fy}`); continue }
        const clicks = Number(r[col('Month Click')]), start = Number(r[col('Start Count')]); if (!Number.isFinite(clicks)) continue
        if (clicks < 0) { negative++; continue }
        const bsm = ((idx + 3) % 12) + 1, y0 = parseInt(fy.slice(0, 4)), bsy = bsm >= 4 ? y0 : y0 + 1, k = `${machine}|${bsy}|${bsm}`
        const a = m.get(k) || { machine_series: machine, bs_year: bsy, bs_month: bsm, clicks_total: 0, machines_read: 0, new_machines: 0, new_machine_clicks: 0 }
        a.clicks_total += clicks; a.machines_read += 1; if (start === 0) { a.new_machines += 1; a.new_machine_clicks += clicks }; m.set(k, a); rows++
      }
      const known = new Set((ds?.fm || []).map((x: any) => x.machine_series)), models = [...new Set([...m.values()].map(a => a.machine_series))]
      setRes({ agg: [...m.values()].sort((a, b) => a.bs_year - b.bs_year || a.bs_month - b.bs_month || a.machine_series.localeCompare(b.machine_series)), rows, negative, badMonth: [...badMonth], noFamily: models.filter(x => !known.has(x)), file: f.name })
    } catch (e: any) { setMsg(e.message || String(e)) }
  }
  async function save() {
    if (!res) return; setBusy(true); setMsg('')
    try {
      for (let i = 0; i < res.agg.length; i += 200) {
        const part = res.agg.slice(i, i + 200)
        let r = await sb.from('digital_tbo_print_volume').upsert(part, { onConflict: 'machine_series,bs_year,bs_month' }); if (r.error) throw r.error
        r = await sb.from('digital_tbo_machine_population').upsert(part.map(a => ({ machine_series: a.machine_series, bs_year: a.bs_year, bs_month: a.bs_month, machines: a.machines_read, is_planned: false })), { onConflict: 'machine_series,bs_year,bs_month' }); if (r.error) throw r.error
      }
      toast(`Saved ${res.agg.length} machine-months from ${res.file}`); setRes(null); reload()
    } catch (e: any) { setMsg(e.message || String(e)) } setBusy(false)
  }
  async function template() {
    const machines = [...new Set<string>((ds?.fm || []).map((x: any) => x.machine_series))].sort(), y = bsYear(12), fys = [y, y + 1, y + 2, y + 3].map(n => `${n}-${String(n + 1).slice(2)}`)
    const buf = await buildClicksTemplate(machines, fys), a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })); a.download = 'monthly_meter_sheet_template.xlsx'; a.click()
  }
  const cols: Col[] = [{ key: 'machine_series', label: 'Machine' }, { key: 'bs_month', label: 'Month (BS)', fmt: (_: any, r: any) => mlabel(r.bs_year, r.bs_month), csv: (_: any, r: any) => mlabel(r.bs_year, r.bs_month) },
    { key: 'clicks_total', label: 'Clicks', n: true, fmt: (v: any) => num(v) }, { key: 'machines_read', label: 'Machines read', n: true }, { key: 'new_machines', label: 'New machines', n: true }]
  return (<section className="sheet"><div className="sheet-head"><h2>Upload the monthly meter sheet</h2><span className="sum">Totals per machine and month are saved. Customer names stay on your computer.</span>
    <div className="push"><button className="btn quiet small" onClick={template} disabled={!ds}>Download template</button></div></div>
    <div className="add"><div><label htmlFor="sheet">Excel file (Monthly_Data.xlsx)</label><input id="sheet" type="file" accept=".xlsx,.xls" onChange={e => pick(e.target.files?.[0])} /></div></div>
    {msg && <p className="error-box" style={{ margin: '0 18px 14px' }}>{msg}</p>}
    {res && <div style={{ padding: '0 0 4px' }}>
      <p className="sum-line" style={{ margin: '0 18px 10px' }}><b>{res.rows} readings</b> became <b>{res.agg.length} machine-months</b> from {res.file}.
        {res.negative > 0 && <> {res.negative} row{res.negative > 1 ? 's' : ''} with negative clicks left out.</>} Saving replaces the same machine-months already in the dashboard.</p>
      {res.badMonth.length > 0 && <p className="notice" style={{ margin: '0 18px 10px' }}>Rows with a month or year I could not read were skipped: {res.badMonth.slice(0, 6).join(', ')}.</p>}
      {res.noFamily.length > 0 && <p className="notice" style={{ margin: '0 18px 10px' }}>These machine models have no toner family yet, so they will not count in the forecast: <b>{res.noFamily.join(', ')}</b>. Add them under Settings, machine model to toner family.</p>}
      <Table bare cols={cols} rows={res.agg} name="meter_sheet_preview" />
      <div className="add"><button className="btn" onClick={save} disabled={busy}>{busy ? 'Saving…' : `Save ${res.agg.length} machine-months`}</button><button className="btn quiet" onClick={() => setRes(null)} disabled={busy}>Cancel</button></div></div>}
  </section>)
}
