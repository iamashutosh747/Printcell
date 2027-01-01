// DPR reads and writes. The database functions check the signed-in person's DPR role (p_code is only
// for the old site's access codes, so it is always null here).
import { supabaseBrowser } from "@/lib/supabase/client";
import type { BizReport } from "./biz";
import type { Cheque, Report, SentCheque, Status } from "./rules";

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
// Biz Print's cheques come from their own tables. Portal logins only, so no p_code.
async function bizRpc<T>(name: string, args: Record<string, unknown> = {}): Promise<T> {
  const { data, error } = await supabaseBrowser().rpc(name, args);
  if (error) throw new Error(error.message);
  return data as T;
}
export async function fetchBizCheques() {
  const d = await bizRpc<{ synced_at: string | null; pdcs: Cheque[] }>("dpr_bizprint_data");
  return { synced_at: d.synced_at, pdcs: (d.pdcs ?? []).map((p): Cheque => ({ ...p, company: "biz" })) };
}
export const setBizSent = (p: Cheque, sent: boolean) =>
  bizRpc("dpr_bizprint_set_sent", { p_v_number: p.v_number, p_gl_code: p.gl_code, p_agent: p.agent_name, p_sent: sent });
export const fetchBizSent = async (from: string, to: string) =>
  ((await bizRpc<SentCheque[] | null>("dpr_bizprint_sent_list", { p_from: from, p_to: to })) ?? []).map((r): SentCheque => ({ ...r, company: "biz" }));
export const fetchBizReport = () => bizRpc<BizReport>("dpr_bizprint_report");
export const setCreditDays = (glCode: string, days: number) => bizRpc("dpr_bizprint_set_credit_days", { p_gl_code: glCode, p_days: days });
export const setBillLimit = (glCode: string, max: number) => bizRpc("dpr_bizprint_set_bill_limit", { p_gl_code: glCode, p_max: max });
export type BizTrendDay = { date: string; total: number; overdue: number; cheques: number; over_limit: number };
export const fetchBizTrends = () => bizRpc<Record<"digital" | "paper", BizTrendDay[]>>("dpr_bizprint_trends");
export type TrendDay = { date: string; total: number | null; over90: number | null; overdue: number; overdue_amount: number };
export type StatusChanges = {
  since: string; as_of: string;
  customers: { gl_code: string; customer_name: string; agent_name: string | null; was: Status | null; now: Status | null }[];
};
export const fetchStatusChanges = async () => {
  const { data, error } = await supabaseBrowser().rpc("dpr_status_changes");
  if (error) throw new Error(error.message);
  return data as StatusChanges | null;
};
export async function fetchTrends() {
  const { data, error } = await supabaseBrowser().rpc("dpr_trends");
  if (error) throw new Error(error.message);
  return (data ?? []) as TrendDay[];
}
export type ExportRow = { gl_code: string; customer_name: string | null; agent_name: string | null; payment_term?: string | null; reminder_days?: number | null };
export const fetchExportRows = () => rpc<ExportRow[]>("dpr_export_customers", {});
