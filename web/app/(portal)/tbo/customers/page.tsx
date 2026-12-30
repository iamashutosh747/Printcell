'use client'
import { useMemo, useState } from 'react'
import { FM, bsMonth, bsYear } from '@/lib/tbo/bs'
import { Col, Field, Panel, Table, canEdit, useApp } from '@/components/tbo/ui'
const STATUS: [string, string][] = [['installed', 'Installed'], ['planned', 'Planned'], ['removed', 'Removed']]
const mlabel = (y?: number | null, m?: number | null) => (y && m ? `${FM[(m - 4 + 12) % 12]} ${y}` : '')
export default function Customers() {
  const { sb, role, ds, reload, toast } = useApp(); const ed = canEdit(role)
  const [f, setF] = useState({ name: '', contact: '', notes: '' }), [msg, setMsg] = useState(''), [open, setOpen] = useState<number | null>(null), [show, setShow] = useState(false)
  const models = useMemo(() => [...new Set<string>((ds?.fm || []).map((r: any) => r.machine_series))].sort(), [ds])
  const rows = useMemo(() => (ds?.cust || []).filter((c: any) => show || c.active).map((c: any) => {
    const ms = (ds?.cm || []).filter((m: any) => m.customer_id === c.id), live = ms.filter((m: any) => m.status !== 'removed')
    return { ...c, n_installed: ms.filter((m: any) => m.status === 'installed').length, n_planned: ms.filter((m: any) => m.status === 'planned').length, models: [...new Set(live.map((m: any) => m.machine_series))].sort().join(', ') }
  }).sort((a: any, b: any) => a.name.localeCompare(b.name)), [ds, show])
  async function add() {
    const { data, error } = await sb.from('digital_tbo_customers').insert({ name: f.name.trim(), contact: f.contact.trim() || null, notes: f.notes.trim() || null }).select('id').single()
    if (error) return setMsg(error.message.includes('uq') ? 'A customer with that name already exists.' : error.message)
    setMsg(''); setF({ name: '', contact: '', notes: '' }); toast(`Added ${f.name.trim()}`, async () => { await sb.from('digital_tbo_customers').delete().eq('id', data.id); reload() }); reload(); setOpen(data.id)
  }
  const cols: Col[] = [{ key: 'name', label: 'Customer', w: true, fmt: (v: string, r: any) => <><b>{v}</b>{!r.active && <span className="cell-sub">Inactive</span>}</>, csv: (v: string) => v }, { key: 'models', label: 'Machine models' },
    { key: 'n_installed', label: 'Installed', n: true }, { key: 'n_planned', label: 'Planned', n: true }, { key: 'contact', label: 'Contact' }, { key: 'notes', label: 'Notes' }]
  const cur = (ds?.cust || []).find((c: any) => c.id === open)
  return (<><div className="bar"><h1>Customers</h1><label style={{ margin: 0, display: 'flex', gap: 8, alignItems: 'center', fontWeight: 400 }}><input type="checkbox" checked={show} onChange={e => setShow(e.target.checked)} />Show inactive</label></div>
    <p className="sum-line">The customers who own the machines these consumables are for, and their machines. A planned machine adds to the clicks forecast from its start month. Customer names stay inside this app and are visible only to people on the access list.</p>
    {msg && <p className="error-box">{msg}</p>}
    {ed && <section className="sheet"><div className="sheet-head"><h2>Add a customer</h2></div><div className="add">
      <Field label="Name"><input value={f.name} onChange={e => setF({ ...f, name: e.target.value })} style={{ width: 280 }} /></Field>
      <Field label="Contact (optional)"><input value={f.contact} onChange={e => setF({ ...f, contact: e.target.value })} /></Field>
      <Field label="Notes (optional)"><input value={f.notes} onChange={e => setF({ ...f, notes: e.target.value })} style={{ width: 260 }} /></Field>
      <button className="btn" disabled={!f.name.trim()} onClick={add}>Add customer</button></div></section>}
    {!ds ? <p className="boot">Loading…</p> : <Table cols={cols} rows={rows} name="customers" title="Customers" onPick={r => setOpen(r.id)} empty={<><b>No customers yet.</b>{ed ? 'Add the first one above, then give it its machines.' : 'An editor can add customers.'}</>} />}
    {cur && <CustomerPanel c={cur} models={models} ed={ed} onClose={() => setOpen(null)} />}</>)
}
function CustomerPanel({ c, models, ed, onClose }: { c: any; models: string[]; ed: boolean; onClose: () => void }) {
  const { sb, ds, reload, toast } = useApp(); const [m, setM] = useState({ machine: '', serial: '', status: 'installed', ym: '', notes: '' }), [msg, setMsg] = useState('')
  const [edit, setEdit] = useState({ name: c.name as string, contact: (c.contact || '') as string, notes: (c.notes || '') as string })
  const mine = (ds?.cm || []).filter((x: any) => x.customer_id === c.id).sort((a: any, b: any) => a.id - b.id)
  const months = Array.from({ length: 36 }, (_, i) => 12 + i)
  async function saveCustomer(patch: object, what: string) { const { error } = await sb.from('digital_tbo_customers').update(patch).eq('id', c.id); if (error) return setMsg(error.message); setMsg(''); toast(`${what} saved`); reload() }
  async function addMachine() {
    const [y, mo] = m.ym ? m.ym.split('-').map(Number) : [null, null]
    const { error } = await sb.from('digital_tbo_customer_machines').insert({ customer_id: c.id, machine_series: m.machine, serial_no: m.serial.trim() || null, status: m.status, from_bs_year: y, from_bs_month: mo, notes: m.notes.trim() || null })
    if (error) return setMsg(error.message); setMsg(''); setM({ machine: '', serial: '', status: 'installed', ym: '', notes: '' }); toast('Machine added'); reload()
  }
  async function setStatus(id: number, status: string) { const { error } = await sb.from('digital_tbo_customer_machines').update({ status }).eq('id', id); if (error) return setMsg(error.message); toast('Machine updated'); reload() }
  async function delMachine(id: number) { if (!confirm('Remove this machine from the customer?')) return; const { error } = await sb.from('digital_tbo_customer_machines').delete().eq('id', id); if (error) return setMsg(error.message); toast('Machine removed'); reload() }
  async function delCustomer() { if (!confirm(`Delete ${c.name} and all their machines? This cannot be undone.`)) return; const { error } = await sb.from('digital_tbo_customers').delete().eq('id', c.id); if (error) return setMsg(error.message); toast(`${c.name} deleted`); reload(); onClose() }
  return (<Panel title={c.name} onClose={onClose}>
    {msg && <p className="error-box">{msg}</p>}
    {ed ? <div className="add" style={{ padding: 0 }}>
      <Field label="Name"><input value={edit.name} onChange={e => setEdit({ ...edit, name: e.target.value })} style={{ width: 220 }} /></Field>
      <Field label="Contact"><input value={edit.contact} onChange={e => setEdit({ ...edit, contact: e.target.value })} style={{ width: 160 }} /></Field>
      <Field label="Notes"><input value={edit.notes} onChange={e => setEdit({ ...edit, notes: e.target.value })} style={{ width: 200 }} /></Field>
      <button className="btn quiet small" disabled={!edit.name.trim() || (edit.name === c.name && edit.contact === (c.contact || '') && edit.notes === (c.notes || ''))} onClick={() => saveCustomer({ name: edit.name.trim(), contact: edit.contact.trim() || null, notes: edit.notes.trim() || null }, 'Customer')}>Save details</button></div>
      : <dl className="facts"><dt>Contact</dt><dd>{c.contact || ''}</dd><dt>Notes</dt><dd>{c.notes || ''}</dd></dl>}
    <h3>Machines</h3>
    <Table bare name={`machines_${c.name}`} cols={[{ key: 'machine_series', label: 'Model' }, { key: 'serial_no', label: 'Serial' }, { key: 'from', label: 'From (BS)' },
      { key: 'status', label: 'Status', fmt: (v: string, r: any) => (ed ? <select aria-label={`Status of ${r.machine_series}`} value={v} onChange={e => setStatus(r.id, e.target.value)}>{STATUS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select> : STATUS.find(s => s[0] === v)?.[1]), csv: (v: string) => v },
      ...(ed ? [{ key: 'x', label: '', fmt: (_: any, r: any) => <button className="link danger" onClick={() => delMachine(r.id)}>Remove</button>, csv: () => '' }] : [])]}
      rows={mine.map((x: any) => ({ ...x, from: mlabel(x.from_bs_year, x.from_bs_month) }))} empty={<><b>No machines yet.</b>{ed ? 'Add the first below.' : ''}</>} />
    {ed && <div><h3>Add a machine</h3><div className="add" style={{ padding: 0 }}>
      <Field label="Model"><select value={m.machine} onChange={e => setM({ ...m, machine: e.target.value })}><option value="">Choose a model</option>{models.map(x => <option key={x}>{x}</option>)}</select></Field>
      <Field label="Serial (optional)"><input value={m.serial} onChange={e => setM({ ...m, serial: e.target.value })} style={{ width: 150 }} /></Field>
      <Field label="Status"><select value={m.status} onChange={e => setM({ ...m, status: e.target.value })}>{STATUS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
      <Field label="From month (BS)"><select value={m.ym} onChange={e => setM({ ...m, ym: e.target.value })}><option value="">Not set</option>{months.map(t => <option key={t} value={`${bsYear(t)}-${bsMonth(t)}`}>{FM[t % 12]} {bsYear(t)}</option>)}</select></Field>
      <button className="btn" disabled={!m.machine} onClick={addMachine}>Add machine</button></div>
      <p className="hint muted" style={{ fontSize: 13, marginTop: 8 }}>A model that is not in the list needs a toner family first: Settings, machine model to toner family. Planned machines add to the forecast clicks from the month you choose.</p></div>}
    {ed && <div><button className="btn quiet danger" onClick={delCustomer}>Delete customer</button> <button className="btn quiet" onClick={() => saveCustomer({ active: !c.active }, c.active ? 'Marked inactive' : 'Marked active')}>{c.active ? 'Mark inactive' : 'Mark active'}</button></div>}
  </Panel>)
}
