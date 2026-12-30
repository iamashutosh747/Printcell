'use client'
import { Col, Colour, Table, canEdit, useApp, num } from '@/components/tbo/ui'
import { notNeeded, tonerItems } from '@/lib/tbo/yields'
/** Rated yield and actual coverage for every toner in the report. A toner added by hand or by the sync appears here to be filled in. */
export default function YieldTable({ onError }: { onError: (m: string) => void }) {
  const { sb, role, ds, reload, toast } = useApp(); const ed = canEdit(role)
  if (!ds) return null
  const find = (key: string, family: string) => ds.set.find((s: any) => s.scope === 'family' && s.scope_key === family && s.setting_key === key && s.bs_month == null)
  const glob = (key: string, d: number) => { const g = ds.set.find((s: any) => s.scope === 'global' && s.setting_key === key && s.bs_month == null); return g?.value_num != null ? Number(g.value_num) : d }
  const ratedCov = glob('rated_coverage_pct', 5), defCol = glob('coverage_colour_pct', 15), defBlack = glob('coverage_black_pct', 10)
  const covKey = (colour: string) => (colour === 'K' ? 'coverage_black_pct' : 'coverage_colour_pct')
  const rows = tonerItems(ds).map(i => {
    const y = ds.yld.find((r: any) => r.family === i.family && r.colour === i.colour), ov = find(covKey(i.colour), i.family), cov = ov?.value_num != null ? Number(ov.value_num) : i.colour === 'K' ? defBlack : defCol
    const machines = ds.fm.filter((r: any) => r.family === i.family).map((r: any) => r.machine_series).sort().join(', ')
    return { ...i, key: `${i.family}|${i.colour}`, rated: y ? Number(y.rated_yield_pages) : null, ovr: ov?.value_num != null ? Number(ov.value_num) : null, cov, def: i.colour === 'K' ? defBlack : defCol, eff: y ? Math.round((Number(y.rated_yield_pages) * ratedCov) / cov) : null, machines, skip: notNeeded(ds.set, i.family) }
  })
  async function saveYield(r: any, v: string) {
    const n = Number(v); if (!v.trim() || !Number.isFinite(n) || n <= 0 || n === r.rated) return
    const { error } = await sb.from('digital_tbo_toner_yield').upsert({ family: r.family, colour: r.colour, rated_yield_pages: Math.round(n), rated_coverage_pct: ratedCov }, { onConflict: 'family,colour' })
    if (error) return onError(error.message); onError(''); toast(`Yield saved for ${r.family} ${r.colour}`); reload()
  }
  async function saveCoverage(r: any, v: string) {
    const key = covKey(r.colour), ex = find(key, r.family), blank = !v.trim(), n = Number(v)
    if (!blank && (!Number.isFinite(n) || n <= 0 || n > 100)) return onError('Coverage must be a percentage between 1 and 100.')
    if (blank && !ex) return; if (!blank && ex && Number(ex.value_num) === n) return
    const q = blank ? sb.from('digital_tbo_forecast_settings').delete().eq('id', ex!.id) : ex ? sb.from('digital_tbo_forecast_settings').update({ value_num: n, updated_at: new Date().toISOString() }).eq('id', ex.id)
      : sb.from('digital_tbo_forecast_settings').insert({ scope: 'family', scope_key: r.family, setting_key: key, value_num: n })
    const { error } = await q; if (error) return onError(error.message); onError(''); toast(blank ? `${r.family} ${r.colour} uses the default coverage again` : `Coverage saved for ${r.family} ${r.colour}`); reload()
  }
  async function setSkip(r: any, on: boolean) {
    const ex = find('yield_not_needed', r.family)
    const { error } = await (ex ? sb.from('digital_tbo_forecast_settings').update({ value_num: on ? 1 : 0 }).eq('id', ex.id) : sb.from('digital_tbo_forecast_settings').insert({ scope: 'family', scope_key: r.family, setting_key: 'yield_not_needed', value_num: on ? 1 : 0 }))
    if (error) return onError(error.message); onError(''); toast(on ? `${r.family} does not need a yield` : `${r.family} needs a yield again`); reload()
  }
  const cols: Col[] = [{ key: 'family', label: 'Toner', fmt: (v: string, r: any) => <><b>{r.label}</b><span className="cell-sub"><Colour c={r.colour} /></span></>, csv: (v: string, r: any) => r.label },
    { key: 'rated', label: `Rated yield (pages at ${ratedCov}%)`, n: true, fmt: (v: number | null, r: any) => (ed ? <input type="number" min="1" aria-label={`Rated yield ${r.family} ${r.colour}`} defaultValue={v ?? ''} placeholder="Enter yield" style={{ width: 130 }} onBlur={e => saveYield(r, e.target.value)} /> : v == null ? '' : num(v)), csv: (v: any) => v },
    { key: 'cov', label: 'Actual coverage (%)', n: true, help: 'Leave empty to use the default', fmt: (_: any, r: any) => (ed ? <input type="number" min="1" max="100" step="0.5" aria-label={`Coverage ${r.family} ${r.colour}`} defaultValue={r.ovr ?? ''} placeholder={String(r.def)} style={{ width: 90 }} onBlur={e => saveCoverage(r, e.target.value)} /> : r.cov), csv: (_: any, r: any) => r.cov },
    { key: 'eff', label: 'Effective yield (pages)', n: true, fmt: (v: number | null) => (v == null ? '' : num(v)), csv: (v: any) => v },
    { key: 'machines', label: 'Machine models', fmt: (v: string) => v || <span className="note-mark">None yet</span>, csv: (v: string) => v },
    { key: 'status', label: 'Check', fmt: (_: any, r: any) => (r.rated != null ? <span className="tag" style={{ ['--s' as any]: '#12b76a' }}>Set</span> : r.skip ? <span className="tag">No yield needed</span> : <span className="late-mark">Needs a yield</span>),
      csv: (_: any, r: any) => (r.rated != null ? 'Set' : r.skip ? 'No yield needed' : 'Needs a yield') },
    ...(ed ? [{ key: 'skip', label: 'No yield needed', fmt: (v: boolean, r: any) => (r.rated == null ? <input type="checkbox" aria-label={`${r.family} needs no yield`} checked={v} onChange={e => setSkip(r, e.target.checked)} /> : ''), csv: (v: boolean) => (v ? 'Yes' : '') }] : [])]
  const need = rows.filter(r => r.rated == null && !r.skip).length
  return <Table search={false} name="toner_yield_coverage" title="Toner yield and coverage" cols={cols} rows={rows}
    sum={need ? `${need} toner${need === 1 ? '' : 's'} still need a yield. Until then the forecast for them uses history only.` : 'Every toner has a yield. Effective yield = rated yield × rated coverage ÷ actual coverage.'} />
}
