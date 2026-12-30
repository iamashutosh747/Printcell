'use client'
import { useState } from 'react'
import { FM, bsMonth, bsYear, tFromBs } from '@/lib/tbo/bs'
import { Col, Field, Table, canEdit, useApp, num } from '@/components/tbo/ui'
import UploadSheet from '@/components/tbo/UploadSheet'
const mlabel = (y: number, m: number) => `${FM[(m - 4 + 12) % 12]} ${y}`
export default function Inputs() {
  const { sb, role, ds, reload, toast } = useApp(); const ed = canEdit(role)
  const [msg, setMsg] = useState(''), [v, setV] = useState<any>({ machine: '', ym: '', clicks: '', read: '', newm: '0', newc: '0' }), [p, setP] = useState<any>({ machine: '', ym: '', n: '' })
  const machines = [...new Set<string>((ds?.fm || []).map((r: any) => r.machine_series))].sort(), months = Array.from({ length: 30 }, (_, i) => 12 + i)
  const fam = (m: string) => ds?.fm.find((r: any) => r.machine_series === m)?.family || ''
  async function addPv() { const [y, m] = v.ym.split('-').map(Number); const { error } = await sb.from('digital_tbo_print_volume').upsert({ machine_series: v.machine, bs_year: y, bs_month: m, clicks_total: Number(v.clicks), machines_read: Number(v.read), new_machines: Number(v.newm || 0), new_machine_clicks: Number(v.newc || 0) }, { onConflict: 'machine_series,bs_year,bs_month' }); setMsg(error?.message || ''); if (!error) { toast('Clicks saved'); reload() } }
  async function addPlan() { const [y, m] = p.ym.split('-').map(Number); const { error } = await sb.from('digital_tbo_machine_population').upsert({ machine_series: p.machine, bs_year: y, bs_month: m, machines: Number(p.n), is_planned: true }, { onConflict: 'machine_series,bs_year,bs_month' }); setMsg(error?.message || ''); if (!error) { toast('Planned machines saved'); reload() } }
  async function delRow(t: string, r: any) { if (!confirm('Delete this row?')) return; const { error } = await sb.from(t).delete().eq('machine_series', r.machine_series).eq('bs_year', r.bs_year).eq('bs_month', r.bs_month); setMsg(error?.message || ''); if (!error) toast('Row deleted'); reload() }
  const del = (t: string): Col[] => (ed ? [{ key: 'x', label: '', fmt: (_: any, r: any) => <button className="link danger" onClick={() => delRow(t, r)}>Delete</button>, csv: () => '' }] : [])
  const pvc: Col[] = [{ key: 'machine_series', label: 'Machine' }, { key: 'fam', label: 'Toner family' }, { key: 'bs_month', label: 'Month (BS)', fmt: (_: any, r: any) => mlabel(r.bs_year, r.bs_month), csv: (_: any, r: any) => mlabel(r.bs_year, r.bs_month) },
    { key: 'clicks_total', label: 'Clicks', n: true, fmt: (x: any) => num(x), help: 'B&W and colour together' }, { key: 'machines_read', label: 'Machines read', n: true }, { key: 'new_machines', label: 'New machines', n: true }, { key: 'new_machine_clicks', label: 'New-machine clicks', n: true, fmt: (x: any) => num(x) }, ...del('digital_tbo_print_volume')]
  const rows = (ds?.pv || []).map((r: any) => ({ ...r, fam: fam(r.machine_series), t: tFromBs(r.bs_year, r.bs_month) })).sort((a: any, b: any) => b.t - a.t || a.machine_series.localeCompare(b.machine_series))
  const planned = (ds?.pop || []).filter((r: any) => r.is_planned)
  return (<><div className="bar"><h1>Clicks and machines</h1></div>
    <p className="sum-line">Monthly clicks per machine model from the meter sheet. B&W and colour are not split. A machine whose counter starts at 0 is new: its first month is left out of the per-machine average.</p>
    {msg && <p className="error-box">{msg}</p>}
    {ed && <UploadSheet />}
    {ed && <section className="sheet"><div className="sheet-head"><h2>Add or correct a month of clicks</h2></div><div className="add">
      <Field label="Machine"><select value={v.machine} onChange={e => setV({ ...v, machine: e.target.value })}><option value="">Choose a machine</option>{machines.map(m => <option key={m}>{m}</option>)}</select></Field>
      <Field label="Month (BS)"><select value={v.ym} onChange={e => setV({ ...v, ym: e.target.value })}><option value="">Choose a month</option>{months.map(t => <option key={t} value={`${bsYear(t)}-${bsMonth(t)}`}>{FM[t % 12]} {bsYear(t)}</option>)}</select></Field>
      <Field label="Total clicks"><input type="number" value={v.clicks} onChange={e => setV({ ...v, clicks: e.target.value })} /></Field><Field label="Machines read"><input type="number" style={{ width: 120 }} value={v.read} onChange={e => setV({ ...v, read: e.target.value })} /></Field>
      <Field label="New machines"><input type="number" style={{ width: 120 }} value={v.newm} onChange={e => setV({ ...v, newm: e.target.value })} /></Field><Field label="New-machine clicks"><input type="number" value={v.newc} onChange={e => setV({ ...v, newc: e.target.value })} /></Field>
      <button className="btn" disabled={!v.machine || !v.ym || !v.clicks || !v.read} onClick={addPv}>Save clicks</button></div></section>}
    <Table cols={pvc} rows={rows} name="print_volume" about={['Clicks per machine model and month from the monthly meter sheet. Black and white and colour are together.', 'A machine whose counter starts at 0 is new: its first month is left out of the per-machine average used for the toner forecast.', 'These totals, and the machines read, also give the seasonal pattern of clicks used in the forecast.']} title="Clicks by machine and month" />
    <h2 style={{ margin: '24px 0 4px' }}>Planned machine additions</h2><p className="sum-line">Extra machines from the month shown onward. They stay in service and raise the forecast clicks for that model.</p>
    {ed && <section className="sheet"><div className="add"><Field label="Machine"><select value={p.machine} onChange={e => setP({ ...p, machine: e.target.value })}><option value="">Choose a machine</option>{machines.map(m => <option key={m}>{m}</option>)}</select></Field>
      <Field label="From month (BS)"><select value={p.ym} onChange={e => setP({ ...p, ym: e.target.value })}><option value="">Choose a month</option>{months.filter(t => t >= 16).map(t => <option key={t} value={`${bsYear(t)}-${bsMonth(t)}`}>{FM[t % 12]} {bsYear(t)}</option>)}</select></Field>
      <Field label="Extra machines"><input type="number" min="1" style={{ width: 120 }} value={p.n} onChange={e => setP({ ...p, n: e.target.value })} /></Field><button className="btn" disabled={!p.machine || !p.ym || !p.n} onClick={addPlan}>Add planned machines</button></div></section>}
    <Table search={false} cols={[{ key: 'machine_series', label: 'Machine' }, { key: 'bs_month', label: 'From (BS)', fmt: (_: any, r: any) => mlabel(r.bs_year, r.bs_month), csv: (_: any, r: any) => mlabel(r.bs_year, r.bs_month) }, { key: 'machines', label: 'Extra machines', n: true }, ...del('digital_tbo_machine_population')]} rows={planned} name="planned_machines" title="Planned additions" empty={<><b>No planned additions.</b>Forecast clicks use the machines read in the latest month.</>} /></>)
}
