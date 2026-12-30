'use client'
import { useState } from 'react'
import { FM, bsMonth, bsYear } from '@/lib/tbo/bs'
import { Col, Field, Table, canEdit, useApp } from '@/components/tbo/ui'
import YieldTable from '@/components/tbo/YieldTable'
const HELP: Record<string, [string, string]> = {
  rated_coverage_pct: ['Rated coverage (%)', 'Coverage the rated yields are quoted at'], coverage_colour_pct: ['Actual coverage, colour toners (%)', 'Cyan, magenta and yellow'], coverage_black_pct: ['Actual coverage, black toners (%)', ''],
  lead_time_sea_months: ['Lead time by sea (months)', ''], lead_time_air_months: ['Lead time by air (months)', ''], safety_z: ['Safety factor (z)', '1.28 is about 90% service'],
  base_months: ['History for the base (months)', 'Method A'], seasonality_shrink: ['Seasonality strength, history', '0 is none, 1 is the full history. Used by Method A'], seasonality_clicks_shrink: ['Seasonality strength, clicks', '0 is flat months, 1 is the full pattern in the click history. 0.5 tested best. Used by Method B'],
  cover_after_arrival_target: ['Order to last after arrival (months)', 'Orders are sized so stock lasts this long once they arrive'], cover_after_arrival_min: ['Minimum cover after arrival (months)', 'Below this, the item is flagged to order'], clicks_avg_months: ['Months for average clicks per machine', 'Method B'],
  blend_weight_b_toner: ['Blend weight on clicks, toners', '1 means clicks only'], blend_weight_b_developer_drum: ['Blend weight on clicks, developers and drums', 'Not used: they follow history'],
  consumption_complete_through: ['Issues complete through', 'Financial year and month, e.g. 2083-84:3 is Ashwin'], clicks_complete_through: ['Clicks complete through', 'e.g. 2083-84:4 is Kartik'] }
export default function Settings() {
  const { sb, role, ds, reload, toast } = useApp(); const ed = canEdit(role); const [msg, setMsg] = useState('')
  const [ix, setIx] = useState<any>({ key: 'increase_index', scope: 'global', sk: '', ym: '', v: '' }), [mf, setMf] = useState<any>({ machine: '', family: '' })
  async function addMachine() { const m = mf.machine.trim(); await sb.from('digital_tbo_family_machine').delete().eq('machine_series', m); const { error } = await sb.from('digital_tbo_family_machine').insert({ machine_series: m, family: mf.family, notes: 'added in Settings' }); if (error) return setMsg(error.message); setMsg(''); setMf({ machine: '', family: '' }); toast(`${m} now uses ${mf.family}`); reload() }
  async function delMachine(m: string, f: string) { const { error } = await sb.from('digital_tbo_family_machine').delete().match({ machine_series: m, family: f }); if (error) return setMsg(error.message); toast(`${m} removed`); reload() }
  async function upd(t: string, patch: any, match: any, what: string) { const { error } = await sb.from(t).update(patch).match(match); if (error) return setMsg(error.message); setMsg(''); toast(`${what} saved`); reload() }
  async function addIx() { const [y, m] = ix.ym.split('-').map(Number); const { error } = await sb.from('digital_tbo_forecast_settings').insert({ scope: ix.scope, scope_key: ix.scope === 'global' ? '' : ix.sk, setting_key: ix.key, bs_year: y, bs_month: m, value_num: Number(ix.v) }); if (error) return setMsg(error.message); setMsg(''); toast('Index added'); reload() }
  async function delSt(id: number) { const { error } = await sb.from('digital_tbo_forecast_settings').delete().eq('id', id); if (error) return setMsg(error.message); toast('Index removed'); reload() }
  const g = (ds?.set || []).filter((r: any) => r.bs_month == null).sort((a: any, b: any) => Object.keys(HELP).indexOf(a.setting_key) - Object.keys(HELP).indexOf(b.setting_key)), idxRows = (ds?.set || []).filter((r: any) => r.bs_month != null)
  const val = (r: any) => (r.value_text != null ? r.value_text : r.value_num)
  const fams = [...new Set<string>((ds?.yld || []).map((r: any) => r.family))], months = Array.from({ length: 18 }, (_, i) => 16 + i)
  const sc: Col[] = [{ key: 'setting_key', label: 'Setting', fmt: (v: string) => <>{HELP[v]?.[0] || v}{HELP[v]?.[1] && <span className="cell-sub">{HELP[v][1]}</span>}</>, csv: (v: string) => HELP[v]?.[0] || v }, { key: 'scope', label: 'Applies to', fmt: (v: string, r: any) => (v === 'global' ? 'All' : r.scope_key) },
    { key: 'value_num', label: 'Value', fmt: (_: any, r: any) => (ed ? <input aria-label={HELP[r.setting_key]?.[0] || r.setting_key} defaultValue={val(r)} style={{ width: 110 }} onBlur={e => { const x = e.target.value.trim(); if (x !== String(val(r))) upd('digital_tbo_forecast_settings', r.value_text != null ? { value_text: x } : { value_num: Number(x) }, { id: r.id }, HELP[r.setting_key]?.[0] || 'Setting') }} /> : val(r)), csv: (_: any, r: any) => val(r) }]
  return (<><div className="bar"><h1>Settings</h1></div>
    <p className="sum-line">Every forecast assumption lives here. A change is used by the Forecast page straight away.{ed ? '' : ' You have view-only access.'}</p>
    {msg && <p className="error-box">{msg}</p>}{!ds ? <p className="boot">Loading…</p> : <>
    <Table cols={sc} rows={g} name="forecast_settings" search={false} title="Forecast assumptions" />
    <section className="sheet"><div className="sheet-head"><h2>Monthly indices</h2><span className="sum">A global and a family value multiply. A month with none is 1.</span></div>
      {ed && <div className="add"><Field label="Index"><select value={ix.key} onChange={e => setIx({ ...ix, key: e.target.value })}><option value="increase_index">Demand increase</option><option value="clicks_index">Clicks per machine</option><option value="seasonality_index">Seasonality override</option></select></Field>
        <Field label="Applies to"><select value={ix.scope} onChange={e => setIx({ ...ix, scope: e.target.value })}><option value="global">All families</option><option value="family">One family</option></select></Field>
        {ix.scope === 'family' && <Field label="Family"><select value={ix.sk} onChange={e => setIx({ ...ix, sk: e.target.value })}><option value="">Choose a family</option>{fams.map(f => <option key={f}>{f}</option>)}</select></Field>}
        <Field label="Month (BS)"><select value={ix.ym} onChange={e => setIx({ ...ix, ym: e.target.value })}><option value="">Choose a month</option>{months.map(t => <option key={t} value={`${bsYear(t)}-${bsMonth(t)}`}>{FM[t % 12]} {bsYear(t)}</option>)}</select></Field>
        <Field label="Value (1 is no change)"><input type="number" step="0.01" style={{ width: 130 }} value={ix.v} onChange={e => setIx({ ...ix, v: e.target.value })} /></Field>
        <button className="btn" disabled={!ix.ym || !ix.v || (ix.scope === 'family' && !ix.sk)} onClick={addIx}>Add index</button></div>}
      <Table bare cols={[{ key: 'setting_key', label: 'Index', fmt: (v: string) => ({ increase_index: 'Demand increase', clicks_index: 'Clicks per machine', seasonality_index: 'Seasonality override' } as any)[v] || v }, { key: 'scope', label: 'Applies to', fmt: (v: string, r: any) => (v === 'global' ? 'All' : r.scope_key) },
        { key: 'bs_month', label: 'Month', fmt: (_: any, r: any) => `${FM[(r.bs_month - 4 + 12) % 12]} ${r.bs_year}` }, { key: 'value_num', label: 'Value', n: true }, ...(ed ? [{ key: 'id', label: '', fmt: (v: number) => <button className="link danger" onClick={() => delSt(v)}>Remove</button> }] : [])]} rows={idxRows} name="monthly_indices" empty={<><b>No monthly indices.</b>Every month uses 1 until you add one.</>} /></section>
    <Table search={false} name="source_mapping" title="Source mapping" sum="How each voucher type counts" cols={[{ key: 'source', label: 'Source' }, { key: 'description', label: 'Meaning' }, { key: 'direction', label: 'Direction' }, { key: 'movement_class', label: 'Class' },
      { key: 'consumption_sign', label: 'Consumption', help: '+1 adds, −1 subtracts, 0 ignores', fmt: (v: number, r: any) => (ed ? <select aria-label={`Consumption sign for ${r.source}`} value={v} onChange={e => upd('digital_tbo_source_mapping', { consumption_sign: Number(e.target.value), counts_as_consumption: Number(e.target.value) !== 0, updated_at: new Date().toISOString() }, { source: r.source }, `Mapping for ${r.source}`)}>{[-1, 0, 1].map(x => <option key={x}>{x}</option>)}</select> : v) }]} rows={ds.sm} />
    <YieldTable onError={setMsg} />
    <section className="sheet"><div className="sheet-head"><h2>Machine model to toner family</h2><span className="sum">Each machine model uses one toner family. Clicks from a model with no family do not count.</span></div>
      {ed && <div className="add"><Field label="Machine model"><input value={mf.machine} onChange={e => setMf({ ...mf, machine: e.target.value })} placeholder="e.g. C4070" /></Field>
        <Field label="Toner family"><select value={mf.family} onChange={e => setMf({ ...mf, family: e.target.value })}><option value="">Choose a family</option>{fams.map(f => <option key={f}>{f}</option>)}</select></Field>
        <button className="btn" disabled={!mf.machine.trim() || !mf.family} onClick={addMachine}>Save machine</button></div>}
      <Table bare cols={[{ key: 'machine_series', label: 'Machine' }, { key: 'family', label: 'Toner family' }, ...(ed ? [{ key: 'x', label: '', fmt: (_: any, r: any) => <button className="link danger" onClick={() => delMachine(r.machine_series, r.family)}>Remove</button> }] : [])]} rows={ds.fm} name="machine_family" /></section></>}</>)
}
