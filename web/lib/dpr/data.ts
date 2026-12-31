// DPR reads and writes. The database functions check the signed-in person's DPR role (p_code is only
// for the old site's access codes, so it is always null here).
import { supabaseBrowser } from "@/lib/supabase/client";
import type { Report, SentCheque } from "./rules";

async function rpc<T>(name: string, args: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabaseBrowser().rpc(name, { p_code: null, ...args });
  if (error) throw Object.assign(new Error(error.message), { code: error.code });
  return data as T;
}

export async function fetchReport(): Promise<Report> {
  const d = await rpc<Report>("dpr_data", {});
  return { ...d, customers: d.customers ?? [], bills: d.bills ?? [], pdcs: d.pdcs ?? [] };
}
export const setChequeSent = (vNumber: string, sent: boolean) => rpc("dpr_pdc_set_sent", { p_v_number: vNumber, p_sent: sent });
export const fetchSent = async (from: string, to: string) => (await rpc<SentCheque[] | null>("dpr_pdc_sent_list", { p_from: from, p_to: to })) ?? [];
export type TrendDay = { date: string; total: number | null; over90: number | null; overdue: number; overdue_amount: number };
export async function fetchTrends() {
  const { data, error } = await supabaseBrowser().rpc("dpr_trends");
  if (error) throw new Error(error.message);
  return (data ?? []) as TrendDay[];
}
export type ExportRow = { gl_code: string; customer_name: string | null; agent_name: string | null; payment_term?: string | null; reminder_days?: number | null };
export const fetchExportRows = () => rpc<ExportRow[]>("dpr_export_customers", {});
