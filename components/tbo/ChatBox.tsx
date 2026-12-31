'use client'
import { Fragment, ReactNode, useEffect, useMemo, useRef, useState } from 'react'
import { compute } from '@/lib/tbo/forecast'
import { runTool } from '@/lib/tbo/chatTools'
import { SUPABASE_KEY, SUPABASE_URL } from '@/lib/config'
import { Icon } from '@/components/tbo/icons'
import { useApp } from '@/components/tbo/ui'

type Msg = { role: 'user' | 'ai' | 'note' | 'error'; text: string }
const STORE = 'tbo_chat', MAX_ROUNDS = 6
const TOOL_LABEL: Record<string, (a: any) => string> = {
  get_item: a => `Looked up ${a?.name || 'an item'}`, list_items: () => 'Checked the item list', overview: () => 'Added up the totals', get_settings: () => 'Read the forecast settings',
  simulate_order: a => `Worked out the order${Array.isArray(a?.orders) && a.orders.length ? ' for ' + a.orders.map((o: any) => o.item).filter(Boolean).slice(0, 3).join(', ') : ''}` }
const IDEAS = ['What is the current stock of TN619 M?', 'Which items need ordering today?', 'If I order 150 of TN619 M by sea, how long will it last?', 'Give me an analysis of TN620 Y']

/** Keep the conversation short without cutting a turn in half: it must start at a person's own question. */
function trim(c: any[]): any[] {
  if (c.length <= 36) return c
  for (let i = c.length - 36; i < c.length; i++) if (c[i].role === 'user' && c[i].parts.some((p: any) => typeof p.text === 'string')) return c.slice(i)
  return []
}
/** A small, safe markdown: bold, code, bullet and numbered lists, tables. Nothing is injected as HTML. */
function inline(s: string): ReactNode[] {
  return s.split(/(\*\*[^*]+\*\*|`[^`]+`)/g).map((p, i) => (p.startsWith('**') && p.endsWith('**') && p.length > 4 ? <b key={i}>{p.slice(2, -2)}</b> : p.startsWith('`') && p.endsWith('`') && p.length > 2 ? <code key={i}>{p.slice(1, -1)}</code> : <Fragment key={i}>{p}</Fragment>))
}
function Md({ text }: { text: string }) {
  const lines = text.replace(/\r/g, '').split('\n'), out: ReactNode[] = []; let i = 0, k = 0
  while (i < lines.length) {
    const ln = lines[i]
    if (!ln.trim()) { i++; continue }
    if (/^\s*\|/.test(ln)) { const rows: string[][] = []; while (i < lines.length && /^\s*\|/.test(lines[i])) { if (!/^\s*\|[\s:|-]+\|?\s*$/.test(lines[i])) rows.push(lines[i].trim().replace(/^\||\|$/g, '').split('|').map(c => c.trim())); i++ }
      out.push(<div className="chat-tw" key={k++}><table><thead><tr>{rows[0]?.map((c, j) => <th key={j}>{inline(c)}</th>)}</tr></thead><tbody>{rows.slice(1).map((r, a) => <tr key={a}>{r.map((c, j) => <td key={j}>{inline(c)}</td>)}</tr>)}</tbody></table></div>); continue }
    if (/^\s*([-*•])\s+/.test(ln)) { const it: string[] = []; while (i < lines.length && /^\s*([-*•])\s+/.test(lines[i])) it.push(lines[i++].replace(/^\s*([-*•])\s+/, '')); out.push(<ul key={k++}>{it.map((t, j) => <li key={j}>{inline(t)}</li>)}</ul>); continue }
    if (/^\s*\d+[.)]\s+/.test(ln)) { const it: string[] = []; while (i < lines.length && /^\s*\d+[.)]\s+/.test(lines[i])) it.push(lines[i++].replace(/^\s*\d+[.)]\s+/, '')); out.push(<ol key={k++}>{it.map((t, j) => <li key={j}>{inline(t)}</li>)}</ol>); continue }
    if (/^#{1,4}\s+/.test(ln)) { out.push(<p key={k++}><b>{inline(ln.replace(/^#{1,4}\s+/, ''))}</b></p>); i++; continue }
    const para: string[] = []; while (i < lines.length && lines[i].trim() && !/^\s*(\||[-*•]\s|\d+[.)]\s|#{1,4}\s)/.test(lines[i])) para.push(lines[i++])
    out.push(<p key={k++}>{para.map((t, j) => <Fragment key={j}>{j > 0 && <br />}{inline(t)}</Fragment>)}</p>)
  }
  return <>{out}</>
}

/** The chat: ask about stock, forecasts and orders. The browser looks things up with the dashboard's own engine; the AI only sees item-level figures. */
export default function ChatBox() {
  const { ds, sb, me } = useApp()
  const [open, setOpen] = useState(false), [msgs, setMsgs] = useState<Msg[]>([]), [busy, setBusy] = useState(false), [q, setQ] = useState('')
  const contents = useRef<any[]>([]), box = useRef<HTMLDivElement>(null), input = useRef<HTMLTextAreaElement>(null)
  const r = useMemo(() => (open && ds ? compute(ds, 'blend', 12) : null), [open, ds])
  useEffect(() => { try { const s = JSON.parse(sessionStorage.getItem(STORE + me) || 'null'); if (s?.msgs) { setMsgs(s.msgs); contents.current = s.contents || [] } } catch { /* a private window */ } }, [])
  useEffect(() => { try { sessionStorage.setItem(STORE + me, JSON.stringify({ msgs: msgs.slice(-60), contents: trim(contents.current) })) } catch { /* too big or blocked */ } }, [msgs, busy])
  useEffect(() => { box.current?.scrollTo({ top: box.current.scrollHeight, behavior: 'smooth' }) }, [msgs, busy, open])
  useEffect(() => { if (!open) return; input.current?.focus(); const k = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false); window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k) }, [open])
  useEffect(() => { const h = () => setOpen(true); window.addEventListener('tbo-chat', h); return () => window.removeEventListener('tbo-chat', h) }, [])

  async function call(): Promise<any[]> {
    const token = (await sb.auth.getSession()).data.session?.access_token; if (!token) throw new Error('Your sign-in has expired. Reload the page and sign in again.')
    const res = await fetch(`${SUPABASE_URL}/functions/v1/digital-tbo-chat`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}`, apikey: SUPABASE_KEY }, body: JSON.stringify({ contents: contents.current }) })
    const j = await res.json().catch(() => ({})); if (!res.ok || !Array.isArray(j.parts)) throw new Error(j.message || j.error || `The chat service answered with an error (${res.status}).`)
    return j.parts
  }
  async function send(text: string) {
    const t = text.trim(); if (!t || busy || !r) return
    contents.current = trim(contents.current); const mark = contents.current.length
    setQ(''); setBusy(true); setMsgs(m => [...m, { role: 'user', text: t }]); contents.current.push({ role: 'user', parts: [{ text: t }] })
    try {
      for (let round = 0; round <= MAX_ROUNDS; round++) {
        const parts = await call(); contents.current.push({ role: 'model', parts })
        const calls = parts.filter((p: any) => p.functionCall)
        if (!calls.length) { const out = parts.filter((p: any) => typeof p.text === 'string' && !p.thought).map((p: any) => p.text).join('').trim(); setMsgs(m => [...m, { role: 'ai', text: out || 'I have no answer for that. Try asking in a different way.' }]); return }
        if (round === MAX_ROUNDS) throw new Error('That took too many steps. Try a simpler question.')
        const answers = calls.map((p: any) => { const n = p.functionCall.name, a = p.functionCall.args || {}; setMsgs(m => [...m, { role: 'note', text: (TOOL_LABEL[n] || (() => 'Looked something up'))(a) }])
          return { functionResponse: { name: n, response: { result: runTool(n, a, { r }) } } } })
        contents.current.push({ role: 'user', parts: answers })
      }
    } catch (e: any) {
      contents.current.length = mark   // drop the unanswered question so the next one starts clean
      setMsgs(m => [...m, { role: 'error', text: e?.message || 'Something went wrong. Try again.' }])
    } finally { setBusy(false) }
  }
  function reset() { contents.current = []; setMsgs([]); try { sessionStorage.removeItem(STORE + me) } catch { /* nothing to clear */ } input.current?.focus() }
  const key = (e: React.KeyboardEvent) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send(q) } }

  return (<>
    {!open && <button className="chat-fab" onClick={() => setOpen(true)} aria-label="Ask the assistant" title="Ask about stock, forecasts and orders"><Icon name="chat" size={22} /><span>Ask</span></button>}
    {open && <section className="chat" role="dialog" aria-label="Ask Digital TBO">
      <header className="chat-head"><span className="chat-ic" aria-hidden="true"><Icon name="chat" size={18} /></span><div><h2>Ask Digital TBO</h2><small>Stock, forecasts and orders</small></div>
        <button className="btn quiet small" onClick={reset} disabled={busy || !msgs.length}>New chat</button><button className="icon-btn" onClick={() => setOpen(false)} aria-label="Close the chat"><Icon name="close" /></button></header>
      <div className="chat-body" ref={box} aria-live="polite">
        {!msgs.length && <div className="chat-empty"><p>Ask in your own words. Type an item name such as <b>TN619 M</b> to see its stock, what is coming and what to order, or ask what would happen if you order a certain amount.</p>
          <div className="chat-ideas">{IDEAS.map(t => <button key={t} onClick={() => send(t)} disabled={!r}>{t}</button>)}</div></div>}
        {msgs.map((m, n) => m.role === 'note' ? <p key={n} className="chat-note"><Icon name="search" size={14} />{m.text}</p>
          : <div key={n} className={'chat-msg ' + m.role}>{m.role === 'ai' ? <Md text={m.text} /> : <p>{m.text}</p>}</div>)}
        {busy && <p className="chat-note"><span className="dots" aria-hidden="true"><i /><i /><i /></span>Thinking</p>}
        {!r && open && <p className="chat-note">Loading the data…</p>}
      </div>
      <footer className="chat-foot"><textarea ref={input} rows={1} value={q} placeholder="Ask about an item, or an order you are planning" aria-label="Your question" onChange={e => { setQ(e.target.value); e.target.style.height = 'auto'; e.target.style.height = Math.min(120, e.target.scrollHeight) + 'px' }} onKeyDown={key} />
        <button className="btn" onClick={() => send(q)} disabled={busy || !q.trim() || !r} aria-label="Send">Send</button>
        <p>Answers use the same figures as the Forecast page. Only item numbers go to the AI, no customer names. Check important orders yourself.</p></footer>
    </section>}
  </>)
}
