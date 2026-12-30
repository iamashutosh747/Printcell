'use client'
import { useEffect, useState } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { fetchAll } from './supabase'
import type { DataSet } from './forecast'
export async function loadDataset(sb: SupabaseClient): Promise<DataSet & { sm: any[]; cust: any[]; orders: any[] }> {
  const [monthly, stock, pv, pop, yld, fm, pipe, set, products, sm, cust, cm, orders] = await Promise.all(
    ['digital_tbo_monthly_consumption', 'digital_tbo_current_stock', 'digital_tbo_print_volume', 'digital_tbo_machine_population', 'digital_tbo_toner_yield', 'digital_tbo_family_machine', 'digital_tbo_pipeline', 'digital_tbo_forecast_settings', 'digital_tbo_products', 'digital_tbo_source_mapping', 'digital_tbo_customers', 'digital_tbo_customer_machines', 'digital_tbo_orders'].map(t => fetchAll(sb, t)))
  return { monthly, stock, pv, pop, yld, fm, pipe, set, products, sm, cust, cm, orders }
}
export function useLoad<T>(fn: () => Promise<T>, deps: any[] = []) {
  const [data, setData] = useState<T | null>(null), [err, setErr] = useState(''), [n, setN] = useState(0)
  useEffect(() => { let on = true; setErr(''); fn().then(d => on && setData(d)).catch(e => on && setErr(e.message || String(e))); return () => { on = false } }, [...deps, n]) // eslint-disable-line
  return { data, err, reload: () => setN(x => x + 1) }
}
