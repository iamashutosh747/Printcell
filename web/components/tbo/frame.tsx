'use client'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { usePathname, useRouter } from 'next/navigation'
import Link from 'next/link'
import { DS, Ctx, Role, Toast } from '@/components/tbo/ui'
import { loadDataset } from '@/lib/tbo/data'
import { compute, statusOf, STATUS } from '@/lib/tbo/forecast'
import { label } from '@/lib/tbo/bs'
import { missingYield } from '@/lib/tbo/yields'
import { Icon } from '@/components/tbo/icons'
import ChatBox from '@/components/tbo/ChatBox'
import { GlobalSearch, Pill, Tabs } from '@/components/tbo/Shell'
import { supabaseBrowser } from '@/lib/supabase/client'

export function TboFrame({ role, me, children }: { role: Role; me: string; children: React.ReactNode }) {
  const path = usePathname(), router = useRouter()
  const [sb] = useState(supabaseBrowser)
  const [ds, setDs] = useState<DS | null>(null), [err, setErr] = useState(''), [toast, setToast] = useState<{ msg: string; undo?: () => void } | null>(null)
  const [n, setN] = useState(0), reload = useCallback(() => setN(x => x + 1), [])
  useEffect(() => { loadDataset(sb).then(d => { setDs(d); setErr('') }).catch(e => setErr(e.message || String(e))) }, [sb, n])
  const side = useMemo(() => { if (!ds) return null; const r = compute(ds, 'blend', 12); const stat = r.items.map(i => ({ i, s: statusOf(i, r.cfg.Lair) })); const need = stat.filter(x => x.i.rec.total > 0).length
    return { need, items: r.items.length, open: ds.orders.filter((o: any) => ['ordered', 'in_transit'].includes(o.status)).length, noMonth: ds.orders.filter((o: any) => ['ordered', 'in_transit'].includes(o.status) && !(o.expected_bs_year && o.expected_bs_month)).length, clicks: label(r.originC), setup: ds.products.filter((p: any) => p.km_group == null && p.product_code < 900000).length, yields: missingYield(ds).length,
      search: stat.map(x => ({ key: x.i.key, label: x.i.label, type: x.i.type, status: STATUS.find(t => t.key === x.s)!.name })) } }, [ds])
  const toastFn = useCallback((msg: string, undo?: () => void) => setToast({ msg, undo }), [])
  const pill = useCallback((h: string): Pill | null => {
    if (!side || !ds) return null
    if (h === '/tbo/stock') return { text: String(ds.stock.length), title: `${ds.stock.length} items in stock` }
    if (h === '/tbo/forecast') return side.need ? { text: String(side.need), hot: true, title: `${side.need} to order` } : null
    if (h === '/tbo/pipeline') return side.noMonth ? { text: String(side.noMonth), hot: true, title: `${side.noMonth} orders need a month` } : { text: String(side.open), title: `${side.open} open orders` }
    if (h === '/tbo/customers') { const c = (ds.cust || []).filter((x: any) => x.active).length; return { text: String(c), title: `${c} customers` } }
    if (h === '/tbo/products') return side.setup ? { text: String(side.setup), hot: true, title: `${side.setup} products to set up` } : null
    if (h === '/tbo/settings') return side.yields ? { text: String(side.yields), hot: true, title: `${side.yields} toners need a yield` } : null
    return null
  }, [side, ds])
  const openItem = useCallback((key: string) => { if (path === '/tbo/forecast') window.dispatchEvent(new CustomEvent('tbo-open', { detail: { item: key } })); else router.push(`/tbo/forecast?item=${encodeURIComponent(key)}`) }, [path, router])
  return (<Ctx.Provider value={{ sb, role, me, ds, reload, toast: toastFn, err }}>
    <div className="tbo">
      <Tabs path={path} role={role} pill={pill} />
      <div className="tbobar">
        <GlobalSearch items={side?.search || []} role={role} onGo={h => router.push(h)} onItem={openItem} />
        {side && <span className="fresh" title="Clicks and machines are complete up to this month">Clicks to {side.clicks}</span>}
        <Link href="/tbo/forecast" className="icon-btn bordered" aria-label={side?.need ? `${side.need} items to order` : 'Forecast'} title={side?.need ? `${side.need} to order` : 'Nothing to order now'}><Icon name="bell" />{!!side?.need && <i className="dot-n" />}</Link>
      </div>
      {err && <p className="error-box">{err}</p>}{children}
      <ChatBox />
      {toast && <Toast msg={toast.msg} undo={toast.undo} close={() => setToast(null)} />}
    </div></Ctx.Provider>)
}
