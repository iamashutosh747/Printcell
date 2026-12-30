'use client'
import { useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { Icon } from '@/components/tbo/icons'
import type { Role } from '@/components/tbo/ui'

export interface NavItem { href: string; label: string; icon: string; role?: Role }
export const NAV: { label: string; items: NavItem[] }[] = [
  { label: 'Menu', items: [{ href: '/tbo', label: 'Overview', icon: 'overview' }, { href: '/tbo/stock', label: 'Stock', icon: 'stock' }, { href: '/tbo/consumption', label: 'Consumption', icon: 'consumption' }, { href: '/tbo/forecast', label: 'Forecast', icon: 'forecast' }, { href: '/tbo/pipeline', label: 'Pipeline', icon: 'pipeline' }] },
  { label: 'Data', items: [{ href: '/tbo/inputs', label: 'Clicks and machines', icon: 'clicks' }, { href: '/tbo/customers', label: 'Customers', icon: 'customers' }, { href: '/tbo/products', label: 'Products', icon: 'products' }] },
  { label: 'Admin', items: [{ href: '/tbo/settings', label: 'Settings', icon: 'settings' }, { href: '/tbo/access', label: 'Access', icon: 'access', role: 'admin' }, { href: '/tbo/sync', label: 'Sync', icon: 'sync' }] },
]
export interface Pill { text: string; hot?: boolean; title?: string }

export function Tabs({ path, role, pill }: { path: string; role: Role; pill: (href: string) => Pill | null }) {
  return (<nav className="tbotabs" aria-label="Digital TBO views">
    {NAV.flatMap(g => g.items).filter(i => !i.role || i.role === role).map(i => { const p = pill(i.href); return (<Link key={i.href} href={i.href} aria-current={path === i.href ? 'page' : undefined} title={p?.title || i.label}>
      {i.label}{p && <span className={'pill ' + (p.hot ? 'hot' : 'mute')}>{p.text}</span>}</Link>) })}
  </nav>)
}

export interface SearchItem { key: string; label: string; type: string; status: string }
/** Find an item or a page from anywhere. Ctrl or ⌘ + K to start. */
export function GlobalSearch({ items, role, onGo, onItem }: { items: SearchItem[]; role: Role; onGo: (href: string) => void; onItem: (key: string) => void }) {
  const [q, setQ] = useState(''), [open, setOpen] = useState(false), [sel, setSel] = useState(0), ref = useRef<HTMLInputElement>(null), wrap = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); ref.current?.focus(); setOpen(true) } }
    const off = (e: MouseEvent) => { if (!wrap.current?.contains(e.target as Node)) setOpen(false) }
    window.addEventListener('keydown', k); document.addEventListener('mousedown', off); return () => { window.removeEventListener('keydown', k); document.removeEventListener('mousedown', off) }
  }, [])
  const hits = useMemo(() => {
    const t = q.trim().toLowerCase(); const pages = NAV.flatMap(g => g.items).filter(i => !i.role || i.role === role).filter(i => !t || i.label.toLowerCase().includes(t)).map(i => ({ kind: 'page' as const, key: i.href, label: i.label, sub: '' }))
    const its = (t ? items.filter(i => i.label.toLowerCase().includes(t) || i.key.toLowerCase().includes(t)) : []).slice(0, 8).map(i => ({ kind: 'item' as const, key: i.key, label: i.label, sub: i.status }))
    return [...its, ...pages.slice(0, t ? 4 : 5)]
  }, [q, items, role])
  const go = (h: (typeof hits)[number]) => { setOpen(false); setQ(''); ref.current?.blur(); h.kind === 'page' ? onGo(h.key) : onItem(h.key) }
  const key = (e: React.KeyboardEvent) => { if (e.key === 'ArrowDown') { e.preventDefault(); setSel(s => Math.min(hits.length - 1, s + 1)) } else if (e.key === 'ArrowUp') { e.preventDefault(); setSel(s => Math.max(0, s - 1)) } else if (e.key === 'Enter' && hits[sel]) { e.preventDefault(); go(hits[sel]) } else if (e.key === 'Escape') { setOpen(false); ref.current?.blur() } }
  return (<div className="gsearch" ref={wrap}><div className="box"><Icon name="search" /><input ref={ref} type="search" role="combobox" aria-expanded={open} aria-controls="gs-list" aria-label="Search items and pages" placeholder="Search items or pages" value={q} onFocus={() => setOpen(true)} onChange={e => { setQ(e.target.value); setSel(0); setOpen(true) }} onKeyDown={key} /><kbd aria-hidden="true">Ctrl K</kbd></div>
    {open && <div className="results" id="gs-list" role="listbox">{hits.length ? hits.map((h, n) => <button key={h.kind + h.key} role="option" aria-selected={n === sel} onMouseEnter={() => setSel(n)} onClick={() => go(h)}>
      <Icon name={h.kind === 'page' ? 'overview' : 'stock'} size={16} />{h.label}{h.sub && <small>{h.sub}</small>}{h.kind === 'page' && <small>Page</small>}</button>) : <p className="none">Nothing matches “{q}”.</p>}</div>}</div>)
}
