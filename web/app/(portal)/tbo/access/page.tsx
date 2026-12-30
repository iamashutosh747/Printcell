'use client'
import { useState } from 'react'
import { fetchAll } from '@/lib/tbo/supabase'
import { useLoad } from '@/lib/tbo/data'
import { Col, Table, useApp } from '@/components/tbo/ui'
export default function Access() {
  const { sb, role, me, toast } = useApp(); const [msg, setMsg] = useState('')
  const { data, err, reload } = useLoad(async () => ({ users: await fetchAll(sb, 'portal_users', 'id,username,full_name,active,is_admin', 'username'), acc: await fetchAll(sb, 'digital_tbo_access') }))
  async function setRole(u: any, r: string, was: string) {
    const q = r === 'none' ? sb.from('digital_tbo_access').delete().eq('portal_user_id', u.id) : sb.from('digital_tbo_access').upsert({ portal_user_id: u.id, role: r }, { onConflict: 'portal_user_id' })
    const { error } = await q; if (error) return setMsg(error.message); setMsg('')
    toast(r === 'none' ? `${u.full_name || u.username} no longer has access` : `${u.full_name || u.username} is now ${r}`, async () => { await (was === 'none' ? sb.from('digital_tbo_access').delete().eq('portal_user_id', u.id) : sb.from('digital_tbo_access').upsert({ portal_user_id: u.id, role: was }, { onConflict: 'portal_user_id' })); reload() }); reload()
  }
  if (role !== 'admin') return <><div className="bar"><h1>Access</h1></div><p className="sum-line">Only an admin can change who has access.</p></>
  const rows = (data?.users || []).filter((u: any) => u.active).map((u: any) => ({ ...u, role: data?.acc.find((a: any) => a.portal_user_id === u.id)?.role || 'none' }))
  const cols: Col[] = [{ key: 'full_name', label: 'Name' }, { key: 'username', label: 'Username' }, { key: 'is_admin', label: 'Portal admin', fmt: (v: boolean) => (v ? 'Yes' : ''), csv: (v: boolean) => (v ? 'Yes' : '') },
    { key: 'role', label: 'Digital TBO access', fmt: (v: string, r: any) => <select aria-label={`Access for ${r.full_name}`} value={v} onChange={e => setRole(r, e.target.value, v)}>{[['none', 'No access'], ['viewer', 'Viewer'], ['editor', 'Editor'], ['admin', 'Admin']].map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>, csv: (v: string) => v }]
  return (<><div className="bar"><h1>Access</h1></div>
    <p className="sum-line">People come from the Print Cell list. <b>Viewer</b> reads. <b>Editor</b> also edits pipeline, clicks, products and settings. <b>Admin</b> also manages this list. You are {me}.</p>
    {(err || msg) && <p className="error-box">{err || msg}</p>}<Table cols={cols} rows={rows} name="access" search={false} title="People" /></>)
}
