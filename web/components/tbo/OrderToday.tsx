'use client'
import { Fragment, useMemo, useState } from 'react'
import { orderToday } from '@/lib/tbo/orderToday'
import { orderTodayPdf } from '@/lib/tbo/exportReport'
import type { ItemResult, Result } from '@/lib/tbo/forecast'
import { Dialog, num } from '@/components/tbo/ui'

/** "If we order today": one small window that adds the items up and explains the order. The same text downloads as a PDF. */
export default function OrderTodayDialog({ r, items, type, onClose }: { r: Result; items: ItemResult[]; type: string; onClose: () => void }) {
  const o = useMemo(() => orderToday(r, items, type === 'All' ? 'all items' : `${type.toLowerCase()}s`), [r, items, type])
  const [busy, setBusy] = useState(false), [err, setErr] = useState('')
  async function pdf() { setBusy(true); setErr(''); try { await orderTodayPdf(o) } catch (e: any) { setErr(e?.message || 'Could not create the PDF') } setBusy(false) }
  return (<Dialog title="If we order today" onClose={onClose} foot={<><button className="btn" onClick={pdf} disabled={busy}>{busy ? 'Preparing…' : 'Download the explanation (PDF)'}</button><button className="btn quiet" onClick={onClose}>Close</button></>}>
    <p className="sum-line" style={{ margin: 0 }}>{o.scope.charAt(0).toUpperCase() + o.scope.slice(1)}, {new Date(o.generated).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}. All items added together.</p>
    <p className="callout" role="status">{o.headline}</p>
    {err && <p className="error-box">{err}</p>}
    <dl className="dfigs">{o.figures.map(([k, v]) => <Fragment key={k}><dt>{k}</dt><dd>{v}</dd></Fragment>)}</dl>
    {o.byType.length > 0 && <div className="tw"><table><thead><tr><th>Type</th><th className="n">Items</th><th className="n">To order</th><th className="n">By air</th><th className="n">By sea</th><th className="n">Pieces</th></tr></thead>
      <tbody>{o.byType.map(t => <tr key={t.type}><td>{t.type}s</td><td className="n">{t.items}</td><td className="n">{t.ordered}</td><td className="n">{num(t.air)}</td><td className="n">{num(t.sea)}</td><td className="n"><b>{num(t.total)}</b></td></tr>)}</tbody></table></div>}
    <section aria-label="How this is worked out"><h3 style={{ marginBottom: 10 }}>How this is worked out</h3>
      <div style={{ display: 'grid', gap: 12 }}>{o.explain.map(e => <div className="exp-block" key={e.title}><h3>{e.title}</h3><p>{e.text}</p></div>)}</div></section>
    <details><summary>Settings used</summary><ul>{o.settings.map(([k, v]) => <li key={k}>{k}: <b>{v}</b></li>)}</ul></details>
    <details><summary>Things to keep in mind</summary><ul>{o.caveats.map(c => <li key={c}>{c}</li>)}</ul></details>
  </Dialog>)
}
