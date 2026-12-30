'use client'
import { fetchAll } from '@/lib/tbo/supabase'
import { useLoad } from '@/lib/tbo/data'
import { Table, useApp } from '@/components/tbo/ui'
const fmt = (v: string | null) => (v ? new Date(v).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' }) : '')
export default function Sync() {
  const { sb } = useApp()
  const { data, err } = useLoad(async () => ({ log: (await fetchAll(sb, 'digital_tbo_sync_log', '*', 'id')).reverse(), tx: await sb.from('digital_tbo_transactions').select('v_date').order('v_date', { ascending: false }).limit(1) }))
  const last = data?.log.find((r: any) => r.status === 'success'), fail = data?.log[0]?.status === 'failed', latest = (data?.tx.data as any)?.[0]?.v_date
  return (<><div className="bar"><h1>Sync</h1></div>
    <p className="sum-line">The office server sends new stock transactions on a schedule. Last successful sync: <b>{last ? fmt(last.finished_at || last.started_at) : 'none yet'}</b>. Latest transaction: <b>{latest || 'none yet'}</b> (AD).</p>
    {err && <p className="error-box">{err}</p>}{fail && <p className="error-box"><span className="late-mark">Latest sync failed</span> {data?.log[0].error}</p>}
    <Table search={false} name="sync_log" title="Sync runs" cols={[{ key: 'id', label: 'Run' }, { key: 'started_at', label: 'Started', fmt: fmt, csv: (v: string) => v }, { key: 'finished_at', label: 'Finished', fmt: fmt, csv: (v: string) => v },
      { key: 'status', label: 'Status', fmt: (v: string) => (v === 'failed' ? <span className="late-mark">Failed</span> : <span className="tag" style={{ ['--s' as any]: v === 'success' ? '#12b76a' : '#f79009' }}>{v === 'success' ? 'Success' : 'Running'}</span>), csv: (v: string) => v },
      { key: 'rows_read', label: 'Rows read', n: true }, { key: 'rows_upserted', label: 'Rows written', n: true }, { key: 'host', label: 'From' }, { key: 'error', label: 'Error' }]} rows={data?.log || []} empty={<><b>No sync runs yet.</b>The first run appears here once the office job is set up.</>} /></>)
}
