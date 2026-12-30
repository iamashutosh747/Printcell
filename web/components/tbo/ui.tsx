'use client'
import { Fragment, ReactElement, ReactNode, cloneElement, createContext, useContext, useEffect, useId, useMemo, useRef, useState } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { DataSet } from '@/lib/tbo/forecast'
import { Icon } from '@/components/tbo/icons'
export type Role = 'viewer' | 'editor' | 'admin'
export type DS = DataSet & { sm: any[]; cust: any[]; orders: any[] }
export const Ctx = createContext<{ sb: SupabaseClient; role: Role; me: string; ds: DS | null; reload: () => void; toast: (msg: string, undo?: () => void) => void; err: string }>(null as any)
export const useApp = () => useContext(Ctx)
export const canEdit = (r: Role) => r === 'editor' || r === 'admin'
export const INK: Record<string, string> = { K: 'var(--ink-k)', C: 'var(--ink-c)', M: 'var(--ink-m)', Y: 'var(--ink-y)', Any: 'var(--ink-any)', 'C/M/Y': 'var(--muted)' }
export const COLOUR_NAME: Record<string, string> = { K: 'Black', C: 'Cyan', M: 'Magenta', Y: 'Yellow', Any: 'Any colour', 'C/M/Y': 'Cyan, magenta, yellow' }
export const num = (v: any, d = 0) => (v == null || v === '' ? '' : Number(v).toLocaleString('en-IN', { maximumFractionDigits: d }))
/** a toner colour: swatch plus its name, never colour alone */
export const Colour = ({ c }: { c: string }) => <span className="chip" style={{ ['--s' as any]: INK[c] || 'var(--faint)' }}>{COLOUR_NAME[c] || c}</span>
export const Dot = ({ c }: { c: string }) => <span className="dot" style={{ ['--i' as any]: INK[c] || 'var(--faint)' }} />

export interface Col { key: string; label: string; n?: boolean; w?: boolean; fmt?: (v: any, r: any) => ReactNode; csv?: (v: any, r: any) => any; help?: string }
export function exportRows(cols: Col[], rows: any[], name: string, kind: 'csv' | 'xlsx', info?: { title?: string; about?: string[] }) {
  const keep = cols.filter(c => c.label)
  const head = keep.map(c => c.label), body = rows.map(r => keep.map(c => (c.csv ? c.csv(r[c.key], r) : r[c.key])))
  if (kind === 'csv') {
    const esc = (v: any) => { const s = v == null ? '' : String(v); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s }
    const blob = new Blob(['﻿' + [head, ...body].map(r => r.map(esc).join(',')).join('\n')], { type: 'text/csv;charset=utf-8' })
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name + '.csv'; a.click(); return
  }
  // Excel always comes with an About sheet: what the table is, when it was made, and what each column means
  import('@/lib/tbo/exportReport').then(m => m.tableWorkbook(head, body, name, info?.title || name.replace(/_/g, ' '), info?.about || [], keep.filter(c => c.help).map(c => [c.label, c.help!] as [string, string])))
}
const SearchIcon = () => <Icon name="search" />
export function Search({ value, onChange, placeholder = 'Search' }: { value: string; onChange: (v: string) => void; placeholder?: string }) {
  const ref = useRef<HTMLInputElement>(null)
  useEffect(() => { const f = (e: KeyboardEvent) => { if (e.key === '/' && !/INPUT|SELECT|TEXTAREA/.test((e.target as HTMLElement).tagName)) { e.preventDefault(); ref.current?.focus() } }; window.addEventListener('keydown', f); return () => window.removeEventListener('keydown', f) }, [])
  return <div className="search"><SearchIcon /><input ref={ref} type="search" placeholder={placeholder} aria-label={placeholder} value={value} onChange={e => onChange(e.target.value)} /><kbd aria-hidden="true">/</kbd></div>
}
/** A sheet of rows: ink band, title and summary, search, exports, sticky header, optional totals row */
export function Table({ cols, rows, name, search = true, total, empty, title, sum, extra, bare, onPick, expand, expandLabel = 'Show details', about }: { cols: Col[]; rows: any[]; name: string; search?: boolean; total?: any; empty?: ReactNode; title?: string; sum?: string; extra?: ReactNode; bare?: boolean; onPick?: (r: any) => void; expand?: (r: any) => ReactNode; expandLabel?: string; about?: string[] }) {
  const [q, setQ] = useState(''), [opened, setOpened] = useState<Set<string>>(new Set()), [cw, setCw] = useState(0), tw = useRef<HTMLDivElement>(null)
  // an opened row keeps the width of what you can see, so its text never scrolls out of view on a phone
  useEffect(() => { if (!expand || !tw.current) return; const el = tw.current; const f = () => setCw(el.clientWidth); f(); const o = new ResizeObserver(f); o.observe(el); return () => o.disconnect() }, [expand])
  const flip = (k: string) => setOpened(o => { const n = new Set(o); n.has(k) ? n.delete(k) : n.add(k); return n })
  const shown = useMemo(() => (q ? rows.filter(r => cols.some(c => String(r[c.key] ?? '').toLowerCase().includes(q.toLowerCase()))) : rows), [q, rows, cols])
  const body = (<div ref={tw} className={shown.length > 14 ? 'tw cap' : 'tw'}><table><thead><tr>{expand && <th className="x"><span className="sr">{expandLabel}</span></th>}{cols.map(c => <th key={c.key + c.label} className={c.n ? 'n' : c.w ? 'w' : ''}>{c.label}{c.help && <span className="help">{c.help}</span>}</th>)}</tr></thead>
    <tbody>{shown.map((r, i) => { const rk = String(r.key ?? i), isOpen = opened.has(rk); return (<Fragment key={rk + ':' + i}><tr className={(onPick ? 'pick ' : '') + (isOpen ? 'opened' : '')} onClick={onPick ? () => onPick(r) : undefined}>
      {expand && <td className="x"><button className="xbtn" aria-expanded={isOpen} aria-label={`${expandLabel}: ${String(r.item ?? rk)}`} onClick={e => { e.stopPropagation(); flip(rk) }}><Icon name="chevright" size={16} /></button></td>}
      {cols.map(c => <td key={c.key + c.label} className={c.n ? 'n' : c.w ? 'w' : ''}>{c.fmt ? c.fmt(r[c.key], r) : r[c.key]}</td>)}</tr>
      {expand && isOpen && <tr className="exp"><td colSpan={cols.length + 1}><div className="exp-in" style={cw ? { width: cw } : undefined}>{expand(r)}</div></td></tr>}</Fragment>) })}</tbody>
    {total && <tfoot><tr>{expand && <td />}{cols.map((c, i) => <td key={c.key + c.label} className={c.n ? 'n' : ''}>{total[c.key] ?? (i === 0 ? 'Total' : '')}</td>)}</tr></tfoot>}</table>
    {!shown.length && <div className="empty">{empty || <><b>No rows match.</b>Clear the search or change the filters.</>}</div>}</div>)
  if (bare) return body
  return (<section className="sheet" aria-label={title || name}>
    <div className="sheet-head">{title && <h2>{title}</h2>}<span className="sum">{sum || `${shown.length} ${shown.length === 1 ? 'row' : 'rows'}`}</span>
      <div className="push">{extra}{search && <Search value={q} onChange={setQ} />}
        <button className="btn quiet small" onClick={() => exportRows(cols, shown, name, 'csv')}>Export CSV</button><button className="btn quiet small" onClick={() => exportRows(cols, shown, name, 'xlsx', { title, about: [...(about || []), ...(q ? [`Search applied: “${q}”.`] : [])] })} title="Excel with a sheet that explains the report">Export Excel</button></div></div>
    {body}</section>)
}
export function Seg<T extends string>({ value, onChange, opts, label }: { value: T; onChange: (v: T) => void; opts: [T, string][]; label?: string }) {
  return <div className="seg" role="group" aria-label={label}>{opts.map(([v, l]) => <button key={v} aria-pressed={v === value} onClick={() => onChange(v)}>{l}</button>)}</div>
}
/** Right-hand drill-down panel (bottom sheet on phones). Esc closes it and focus returns to what opened it. */
export function Panel({ title, onClose, children, band }: { title: ReactNode; onClose: () => void; children: ReactNode; band?: string }) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => { const prev = document.activeElement as HTMLElement | null; ref.current?.focus(); const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose(); window.addEventListener('keydown', k); return () => { window.removeEventListener('keydown', k); prev?.focus?.() } }, []) // eslint-disable-line
  return (<><div className="scrim" onClick={onClose} /><aside className="panel" role="dialog" aria-modal="true" aria-label="Details" ref={ref} tabIndex={-1} style={band ? ({ ['--band' as any]: band }) : undefined}>
    <div className="panel-head">{band && <i className="sw-dot" aria-hidden="true" />}<h2>{title}</h2><button className="icon-btn" onClick={onClose} aria-label="Close"><Icon name="close" /></button></div><div className="panel-body">{children}</div></aside></>)
}
/** A small window in the middle of the page. Esc or a click outside closes it, and focus goes back to what opened it. */
export function Dialog({ title, onClose, children, foot }: { title: ReactNode; onClose: () => void; children: ReactNode; foot?: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => { const prev = document.activeElement as HTMLElement | null; ref.current?.focus(); const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose(); window.addEventListener('keydown', k); return () => { window.removeEventListener('keydown', k); prev?.focus?.() } }, []) // eslint-disable-line
  return (<div className="dlg-scrim" onMouseDown={e => { if (e.target === e.currentTarget) onClose() }}><div className="dlg" role="dialog" aria-modal="true" aria-label={typeof title === 'string' ? title : 'Details'} ref={ref} tabIndex={-1}>
    <div className="dlg-head"><h2>{title}</h2><button className="icon-btn" onClick={onClose} aria-label="Close"><Icon name="close" /></button></div><div className="dlg-body">{children}</div>{foot && <div className="dlg-foot">{foot}</div>}</div></div>)
}
export function Toast({ msg, undo, close }: { msg: string; undo?: () => void; close: () => void }) {
  useEffect(() => { const t = setTimeout(close, 6000); return () => clearTimeout(t) }, [msg]) // eslint-disable-line
  return <div className="toast" role="status">{msg}{undo && <button onClick={() => { undo(); close() }}>Undo</button>}</div>
}
/** A label tied to its control, so screen readers and click-on-label work */
export function Field({ label, children }: { label: string; children: ReactElement }) {
  const id = useId()
  return <div><label htmlFor={id}>{label}</label>{cloneElement(children as ReactElement<any>, { id })}</div>
}
// ---------- charts: colours come from the theme (CSS), so light and dark both read ----------
export interface ChartMark { i: number; kind: 'arrive' | 'order' }
export interface ChartSeries { name: string; color: string; values: (number | null)[]; dash?: boolean; area?: boolean }
export function LineChart({ labels, series, h = 200, w = 760, tipLabels, unit = '', note, marks }: { labels: string[]; series: ChartSeries[]; h?: number; w?: number; tipLabels?: string[]; unit?: string; note?: (i: number) => ReactNode; marks?: ChartMark[] }) {
  const pad = 40, all = series.flatMap(s => s.values.filter((v): v is number => v != null)); const mx = Math.max(1, ...all), mn = Math.min(0, ...all)
  const span = w - pad - 20, x = (i: number) => pad + (i * span) / Math.max(1, labels.length - 1), y = (v: number) => h - 26 - ((v - mn) / (mx - mn || 1)) * (h - 40)
  const [at, setAt] = useState<number | null>(null), box = useRef<SVGSVGElement>(null), gid = useId().replace(/:/g, '')
  const pick = (clientX: number) => { const r = box.current?.getBoundingClientRect(); if (!r) return; const vx = ((clientX - r.left) / r.width) * w; setAt(Math.max(0, Math.min(labels.length - 1, Math.round(((vx - pad) / span) * (labels.length - 1))))) }
  const key = (e: React.KeyboardEvent) => { if (e.key === 'ArrowRight') { e.preventDefault(); setAt(v => Math.min(labels.length - 1, (v ?? -1) + 1)) } else if (e.key === 'ArrowLeft') { e.preventDefault(); setAt(v => Math.max(0, (v ?? labels.length) - 1)) } else if (e.key === 'Escape') setAt(null) }
  const fmt = (v: number) => Math.round(v).toLocaleString('en-IN') + unit
  // a run of points becomes one path; a gap (null) starts a new one
  const runs = (vals: (number | null)[]) => { const out: [number, number][][] = []; let cur: [number, number][] = []; vals.forEach((v, i) => { if (v == null) { if (cur.length) out.push(cur); cur = [] } else cur.push([x(i), y(v)]) }); if (cur.length) out.push(cur); return out }
  const slot = span / Math.max(1, labels.length - 1)
  return (<div><div style={{ overflowX: 'auto' }}><div className="chartbox">
    <svg ref={box} className="chart live" viewBox={`0 0 ${w} ${h}`} role="group" tabIndex={0} aria-label="Chart. Use the left and right arrow keys, or hover, to read each month." onPointerMove={e => pick(e.clientX)} onPointerDown={e => pick(e.clientX)} onPointerLeave={e => { if (e.pointerType === 'mouse') setAt(null) }} onKeyDown={key} onBlur={() => setAt(null)}>
      <defs>{series.filter(s => s.area).map(s => <linearGradient key={s.name} id={`${gid}-${s.name.replace(/\W/g, '')}`} x1="0" y1="0" x2="0" y2="1"><stop offset="0%" style={{ stopColor: s.color, stopOpacity: 0.22 }} /><stop offset="100%" style={{ stopColor: s.color, stopOpacity: 0 }} /></linearGradient>)}</defs>
      {[0, 0.33, 0.66, 1].map(f => { const v = mn + f * (mx - mn); return <g key={f}><line className="gl" x1={pad} x2={w - 10} y1={y(v)} y2={y(v)} /><text x={pad - 8} y={y(v) + 4} textAnchor="end">{Math.round(v).toLocaleString('en-IN')}</text></g> })}
      {mn < 0 && <line className="zero" x1={pad} x2={w - 10} y1={y(0)} y2={y(0)} strokeDasharray="3 3" />}
      {labels.map((l, i) => (i % Math.max(1, Math.ceil((labels.length * 50) / w)) !== 0 && at !== i ? null : <text key={i} x={x(i)} y={h - 6} textAnchor="middle" className={at === i ? 'lab-on' : ''}>{l}</text>))}
      {at != null && <rect className="band" x={x(at) - slot / 2} y={6} width={slot} height={h - 32} rx="6" />}
      {series.filter(s => s.area).map(s => runs(s.values).map((r, n) => <path key={s.name + n} d={`M${r[0][0]},${y(0)} ${r.map(p => `L${p[0]},${p[1]}`).join(' ')} L${r[r.length - 1][0]},${y(0)} Z`} fill={`url(#${gid}-${s.name.replace(/\W/g, '')})`} stroke="none" />))}
      {series.map(s => runs(s.values).map((r, n) => <polyline key={s.name + n} fill="none" style={{ stroke: s.color }} strokeWidth="2" strokeDasharray={s.dash ? '5 4' : undefined} points={r.map(p => p.join(',')).join(' ')} />))}
      {series.map(s => s.values.map((v, i) => (v == null || (labels.length > 16 && at !== i) ? null : <circle key={s.name + i} className={at === i ? undefined : 'dotc'} cx={x(i)} cy={y(v)} r={at === i ? 5 : 2.5} style={{ stroke: s.color, fill: at === i ? s.color : undefined }} strokeWidth="2" />)))}
      {(marks || []).map((m, n) => m.kind === 'arrive' ? <path key={n} d={`M${x(m.i) - 6},${h - 29} L${x(m.i) + 6},${h - 29} L${x(m.i)},${h - 42} Z`} style={{ fill: 'var(--ok)', stroke: 'var(--card)' }} strokeWidth="1" /> : <path key={n} d={`M${x(m.i) + 12},${h - 42} l6,6.5 l-6,6.5 l-6,-6.5 Z`} style={{ fill: 'var(--card)', stroke: 'var(--text)' }} strokeWidth="2" />)}
      {at != null && <line className="guide" x1={x(at)} x2={x(at)} y1={6} y2={h - 28} strokeWidth="1" strokeDasharray="2 3" />}
    </svg>
    {at != null && <div className="tip" role="status" style={{ left: `${(x(at) / w) * 100}%`, transform: at > labels.length / 2 ? 'translateX(calc(-100% - 12px))' : 'translateX(12px)' }}>
      <b>{tipLabels?.[at] ?? labels[at]}</b>{series.map(s => (s.values[at] == null ? null : <span key={s.name}><i style={{ ['--i' as any]: s.color }} />{s.name}<em>{fmt(s.values[at] as number)}</em></span>))}{note && note(at)}</div>}
  </div></div><div className="legend">{series.map(s => <span key={s.name}><i style={{ ['--i' as any]: s.color }} />{s.name}</span>)}{marks?.some(m => m.kind === 'arrive') && <span><b className="mk up" aria-hidden="true" />Orders arriving</span>}{marks?.some(m => m.kind === 'order') && <span><b className="mk dia" aria-hidden="true" />Order to place</span>}</div></div>)
}
/** Small bars for a row of months: hover or focus a bar to read its month and figure */
export function Spark({ values, labels, color = 'var(--brand)', unit = '' }: { values: number[]; labels: string[]; color?: string; unit?: string }) {
  const mx = Math.max(1, ...values), bw = 9, gap = 3
  return (<svg className="spark" width={values.length * (bw + gap)} height="28" viewBox={`0 0 ${values.length * (bw + gap)} 28`} role="img" aria-label={values.map((v, i) => `${labels[i]}: ${Math.round(v)}`).join(', ')}>
    {values.map((v, i) => { const hh = Math.max(2, (v / mx) * 26); return <rect key={i} x={i * (bw + gap)} y={28 - hh} width={bw} height={hh} rx="3" style={{ fill: color }}><title>{`${labels[i]}: ${Math.round(v).toLocaleString('en-IN')}${unit}`}</title></rect> })}</svg>)
}
/** Monthly bars with the figure above each: rounded, brand blue, months that are not complete drawn lighter */
export function Bars({ labels, values, partial = [], h = 200, w = 760, unit = '' }: { labels: string[]; values: number[]; partial?: boolean[]; h?: number; w?: number; unit?: string }) {
  const mx = Math.max(1, ...values), pad = 12, slot = (w - pad * 2) / values.length, bw = Math.min(30, slot * 0.5), top = 28, base = h - 28, id = useId().replace(/:/g, '')
  return (<div style={{ overflowX: 'auto' }}><svg className="chart" style={{ minWidth: Math.min(w, 44 * values.length) }} viewBox={`0 0 ${w} ${h}`} role="img" aria-label="Monthly totals">
    <defs><linearGradient id={id} x1="0" y1="0" x2="0" y2="1"><stop offset="0%" style={{ stopColor: 'var(--brand)', stopOpacity: 0.55 }} /><stop offset="100%" style={{ stopColor: 'var(--brand)' }} /></linearGradient></defs>
    <line className="gl" x1={pad} x2={w - pad} y1={base} y2={base} />
    {values.map((v, i) => { const bh = Math.max(v > 0 ? 3 : 0, (v / mx) * (base - top)), cx = pad + slot * i + slot / 2
      return <g key={i}><rect x={cx - bw / 2} y={base - bh} width={bw} height={bh} rx={Math.min(8, bw / 2)} fill={partial[i] ? 'none' : `url(#${id})`} style={partial[i] ? { stroke: 'var(--brand)', strokeDasharray: '4 3' } : undefined} strokeWidth={partial[i] ? 1.5 : 0}><title>{`${labels[i]}${partial[i] ? ' (not complete)' : ''}: ${Math.round(v).toLocaleString('en-IN')}${unit}`}</title></rect>
        <text x={cx} y={h - 8} textAnchor="middle">{labels[i]}{partial[i] ? '*' : ''}</text>
        <text className="bar-val" x={cx} y={base - bh - 7} textAnchor="middle">{v ? Math.round(v).toLocaleString('en-IN') : ''}</text></g> })}</svg></div>)
}
