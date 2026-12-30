'use client'
import { useMemo, useState } from 'react'
import { Col, Colour, Field, Panel, Seg, Table, canEdit, useApp } from '@/components/tbo/ui'
const MANUAL_FROM = 900000   // accounting codes are far below this; products added by hand get codes from here up
const isManual = (p: any) => p.product_code >= MANUAL_FROM
const blank = { name: '', type: 'Toner', family: '', colour: 'K', part: '' }
export default function Products() {
  const { sb, role, ds, reload, toast } = useApp(); const ed = canEdit(role)
  const [view, setView] = useState<'report' | 'setup' | 'all'>('report'), [msg, setMsg] = useState(''), [f, setF] = useState(blank), [link, setLink] = useState<any>(null)
  const products = ds?.products || []
  const setup = useMemo(() => products.filter((p: any) => p.km_group == null && !isManual(p)), [products])
  const families = useMemo(() => [...new Set<string>(products.filter((p: any) => p.in_scope && p.family).map((p: any) => p.family))].sort(), [products])
  async function save(r: any, patch: any) {
    const { error } = await sb.from('digital_tbo_products').update({ ...patch, updated_at: new Date().toISOString() }).eq('product_code', r.product_code); if (error) return setMsg(error.message); setMsg('')
    const back = Object.fromEntries(Object.keys(patch).map(k => [k, r[k]])); toast(`Saved ${r.display_name || r.product_name}`, async () => { await sb.from('digital_tbo_products').update(back).eq('product_code', r.product_code); reload() }); reload()
  }
  async function add() {
    const code = Math.max(MANUAL_FROM, ...products.filter(isManual).map((p: any) => p.product_code)) + 1, name = f.name.trim(), fam = f.family.trim().toUpperCase()
    const { error } = await sb.from('digital_tbo_products').insert({ product_code: code, product_name: name, display_name: name, short_name: f.part.trim() || null, km_group: 'KM', class: 'Consumable', item_type: f.type, family: fam, colour: f.colour, in_scope: true, unit: 'PCS', superseded_note: null })
    if (error) return setMsg(error.message); setMsg(''); setF(blank)
    const needs = f.type === 'Toner' && !(ds?.yld || []).some((y: any) => y.family === fam) ? ' Add its rated yield under Settings so the clicks forecast can use it.' : ''
    toast(`Added ${name}.${needs}`, async () => { await sb.from('digital_tbo_products').delete().eq('product_code', code); reload() }); reload()
  }
  async function del(r: any) {
    if ((ds?.pipe || []).some((p: any) => p.product_code === r.product_code)) return setMsg('This product has order lines in the pipeline. Remove or move them first.')
    if (!confirm(`Delete ${r.display_name || r.product_name}?`)) return
    const { error } = await sb.from('digital_tbo_products').delete().eq('product_code', r.product_code); if (error) return setMsg(error.message); toast('Product deleted'); reload()
  }
  const rows = useMemo(() => products.filter((p: any) => view === 'all' || (view === 'report' ? p.in_scope : p.km_group == null && !isManual(p))).sort((a: any, b: any) => a.product_code - b.product_code), [products, view])
  const nameOf = (code: number) => { const t = products.find((x: any) => x.product_code === code); return t ? t.display_name || t.product_name : String(code) }
  async function merge(r: any, target: number | null) {
    const t = target == null ? null : products.find((x: any) => x.product_code === target)
    const note = t ? `Merged into ${t.display_name || t.product_name}` : null
    const { error } = await sb.from('digital_tbo_products').update({ merged_into: target, superseded_note: note, updated_at: new Date().toISOString() }).eq('product_code', r.product_code); if (error) return setMsg(error.message); setMsg('')
    toast(t ? `${r.display_name || r.product_name} is now merged into ${t.display_name || t.product_name}. Its history counts there.` : `${r.display_name || r.product_name} is listed on its own again`, async () => { await sb.from('digital_tbo_products').update({ merged_into: r.merged_into ?? null, superseded_note: r.superseded_note ?? null }).eq('product_code', r.product_code); reload() }); reload()
  }
  const mergeSelect = (r: any) => {
    const cands = products.filter((x: any) => x.product_code !== r.product_code && x.in_scope && !x.merged_into && x.family === r.family && x.colour === r.colour)
    if (!r.merged_into && (!cands.length || !r.in_scope)) return r.superseded_note || ''
    return <div><select aria-label={`Merge ${r.display_name || r.product_name} into`} value={r.merged_into ?? ''} onChange={e => merge(r, e.target.value ? Number(e.target.value) : null)}><option value="">{r.merged_into ? 'Not merged' : 'Merge into…'}</option>{cands.map((x: any) => <option key={x.product_code} value={x.product_code}>{x.display_name || x.product_name}</option>)}{r.merged_into && !cands.some((x: any) => x.product_code === r.merged_into) && <option value={r.merged_into}>{nameOf(r.merged_into)}</option>}</select>{!r.merged_into && r.superseded_note && <span className="cell-sub">{r.superseded_note}</span>}</div>
  }
  const sel = (key: string, opts: string[]) => (v: any, r: any) => (ed ? <select aria-label={key} value={v || ''} onChange={e => save(r, { [key]: e.target.value || null })}><option value=""></option>{opts.map(o => <option key={o}>{o}</option>)}</select> : v)
  const cols: Col[] = [{ key: 'display_name', label: 'Product', w: true, fmt: (v: any, r: any) => (ed ? <div><input aria-label="Product name" defaultValue={v || r.product_name} style={{ width: '100%', minWidth: 240 }} onBlur={e => { const x = e.target.value.trim(); if (x && x !== (v || r.product_name)) save(r, { display_name: x }) }} />
      {isManual(r) && <span className="note-mark">Added by hand</span>}{!isManual(r) && r.km_group == null && <span className="note-mark">Needs setup</span>}</div> : <>{v || r.product_name}{isManual(r) && <span className="cell-sub">Added by hand</span>}</>), csv: (v: any, r: any) => v || r.product_name },
    { key: 'short_name', label: 'Part no.' },
    { key: 'km_group', label: 'Group', fmt: sel('km_group', ['KM', 'Non-KM']), csv: (v: any) => v }, { key: 'class', label: 'Class', fmt: sel('class', ['Consumable', 'Spare', 'Equipment']), csv: (v: any) => v },
    { key: 'item_type', label: 'Type', fmt: sel('item_type', ['Toner', 'Developer', 'Drum']), csv: (v: any) => v },
    { key: 'family', label: 'Family', fmt: (v: any, r: any) => (ed ? <input aria-label="family" list="families" defaultValue={v || ''} style={{ width: 90 }} onBlur={e => e.target.value.trim().toUpperCase() !== (v || '') && save(r, { family: e.target.value.trim().toUpperCase() || null })} /> : v), csv: (v: any) => v },
    { key: 'colour', label: 'Colour', fmt: (v: any, r: any) => (ed ? sel('colour', ['K', 'C', 'M', 'Y', 'Any', 'C/M/Y'])(v, r) : v ? <Colour c={v} /> : ''), csv: (v: any) => v },
    { key: 'superseded_note', label: 'Replaced or merged', fmt: (v: any, r: any) => (ed ? mergeSelect(r) : r.merged_into ? `Merged into ${nameOf(r.merged_into)}` : v), csv: (v: any, r: any) => (r.merged_into ? `Merged into ${nameOf(r.merged_into)}` : v || '') }, { key: 'in_scope', label: 'In report', fmt: (v: boolean, r: any) => (ed ? <input type="checkbox" aria-label="In report" checked={v} onChange={e => save(r, { in_scope: e.target.checked })} /> : v ? 'Yes' : ''), csv: (v: boolean) => (v ? 'Yes' : '') },
    ...(ed ? [{ key: 'x', label: '', fmt: (_: any, r: any) => (isManual(r) ? <span style={{ display: 'flex', gap: 12 }}><button className="link" onClick={() => setLink(r)}>Link to accounting</button><button className="link danger" onClick={() => del(r)}>Delete</button></span> : ''), csv: () => '' }] : [])]
  return (<><div className="bar"><h1>Products</h1><Seg label="Which products" value={view} onChange={setView} opts={[['report', 'In the report'], ['setup', `Needs setup${setup.length ? ` (${setup.length})` : ''}`], ['all', `All ${products.length}`]]} /></div>
    <p className="sum-line">The master for the report. A product needs a family, type and colour, and "In report" ticked, to appear in stock and the forecast. New products from accounting arrive under Needs setup. Toner yields are under Settings.</p>
    {msg && <p className="error-box">{msg}</p>}
    <datalist id="families">{families.map(x => <option key={x} value={x} />)}</datalist>
    {ed && <section className="sheet"><div className="sheet-head"><h2>Add a product</h2><span className="sum">For an item that is not in accounting yet. It shows at zero stock until accounting has it; then use Link to accounting.</span></div><div className="add">
      <Field label="Name"><input value={f.name} onChange={e => setF({ ...f, name: e.target.value })} placeholder="e.g. TN636K - C1060" style={{ width: 240 }} /></Field>
      <Field label="Type"><select value={f.type} onChange={e => setF({ ...f, type: e.target.value })}>{['Toner', 'Developer', 'Drum'].map(x => <option key={x}>{x}</option>)}</select></Field>
      <Field label="Family"><input list="families" value={f.family} onChange={e => setF({ ...f, family: e.target.value })} placeholder="e.g. TN636" style={{ width: 110 }} /></Field>
      <Field label="Colour"><select value={f.colour} onChange={e => setF({ ...f, colour: e.target.value })}>{[['K', 'Black'], ['C', 'Cyan'], ['M', 'Magenta'], ['Y', 'Yellow'], ['Any', 'Any colour'], ['C/M/Y', 'Cyan, magenta, yellow']].map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
      <Field label="Part no. (optional)"><input value={f.part} onChange={e => setF({ ...f, part: e.target.value })} style={{ width: 130 }} /></Field>
      <button className="btn" disabled={!f.name.trim() || !f.family.trim()} onClick={add}>Add product</button></div></section>}
    {!ds ? <p className="boot">Loading…</p> : <Table cols={cols} rows={rows} name="products" about={['The product master for the report: family, type and colour decide where a product appears in stock and the forecast.']} title={view === 'setup' ? 'Products that need setup' : view === 'all' ? 'All products' : 'Products in the report'} empty={view === 'setup' ? <><b>Nothing needs setup.</b>New products from accounting appear here after the next sync.</> : undefined} />}
    {link && <LinkPanel manual={link} onClose={() => setLink(null)} />}</>)
}
/** Replace a hand-added product with the real accounting product once it exists */
function LinkPanel({ manual, onClose }: { manual: any; onClose: () => void }) {
  const { sb, ds, reload, toast } = useApp(); const [target, setTarget] = useState(''), [msg, setMsg] = useState(''), [q, setQ] = useState('')
  const options = (ds?.products || []).filter((p: any) => !isManual(p) && p.km_group == null && (p.display_name || p.product_name).toLowerCase().includes(q.toLowerCase())).slice(0, 60)
  async function go() {
    const code = Number(target); const t = (ds?.products || []).find((p: any) => p.product_code === code); if (!t) return
    const steps: [string, any][] = [
      ['copy setup', await sb.from('digital_tbo_products').update({ display_name: manual.display_name || manual.product_name, km_group: 'KM', class: manual.class, item_type: manual.item_type, family: manual.family, colour: manual.colour, superseded_note: manual.superseded_note, in_scope: true, updated_at: new Date().toISOString() }).eq('product_code', code)],
      ['move order lines', await sb.from('digital_tbo_pipeline').update({ product_code: code }).eq('product_code', manual.product_code)]]
    const bad = steps.find(s => s[1].error); if (bad) return setMsg(`Could not ${bad[0]}: ${bad[1].error.message}`)
    const del = await sb.from('digital_tbo_products').delete().eq('product_code', manual.product_code); if (del.error) return setMsg(del.error.message)
    toast(`${manual.display_name || manual.product_name} is now linked to ${t.product_name}`); reload(); onClose()
  }
  return (<Panel title="Link to accounting" onClose={onClose}>
    <p className="why">{manual.display_name || manual.product_name} was added by hand. Pick the matching product that accounting created. Its setup, short name and any order lines move to that product, and the hand-added entry is removed.</p>
    {msg && <p className="error-box">{msg}</p>}
    <Field label="Find the accounting product"><input value={q} onChange={e => setQ(e.target.value)} placeholder="Type part of the name" style={{ width: '100%' }} /></Field>
    <Field label="Accounting product"><select size={8} value={target} onChange={e => setTarget(e.target.value)} style={{ width: '100%', height: 'auto' }}>{options.map((p: any) => <option key={p.product_code} value={p.product_code}>{p.display_name || p.product_name}</option>)}</select></Field>
    {!options.length && <p className="muted">No unclassified accounting products match. New ones appear after the next sync.</p>}
    <div className="add" style={{ padding: 0 }}><button className="btn" disabled={!target} onClick={go}>Link and remove the hand-added entry</button><button className="btn quiet" onClick={onClose}>Cancel</button></div>
  </Panel>)
}
