import type { SupabaseClient } from '@supabase/supabase-js'
export async function fetchAll<T = any>(sb: SupabaseClient, table: string, select = '*', order?: string): Promise<T[]> {
  const out: T[] = []
  for (let from = 0; ; from += 1000) {
    let q = sb.from(table).select(select).range(from, from + 999); if (order) q = q.order(order)
    const { data, error } = await q; if (error) throw new Error(`${table}: ${error.message}`)
    out.push(...(data as T[])); if (!data || data.length < 1000) return out
  }
}
