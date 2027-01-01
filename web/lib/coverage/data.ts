import "server-only";
// Coverage reads. These database functions take the dashboard's shared token, so they run on the server only,
// and every page checks the person's Coverage access first.
import { SUPABASE_KEY, SUPABASE_URL } from "@/lib/config";
import type { Dashboard, Dispatch, MachineDays } from "./rules";

export const hasToken = () => Boolean(process.env.DASH_TOKEN);

async function rpc<T>(fn: string, body: Record<string, unknown>): Promise<T> {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${fn}`, {
    method: "POST",
    headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({ p_token: process.env.DASH_TOKEN, ...body }),
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`${fn} failed: ${res.status}`);
  return res.json();
}

export const getDashboard = (fy: string[]) => rpc<Dashboard>("cov_dashboard", { p_fy: fy });
export const getMachineDays = (serial: string, fy: string[]) => rpc<MachineDays>("cov_machine_days", { p_serial: serial, p_fy: fy });
export const getDailyTotals = (fy: string[]) => rpc<{ day: string; clicks: number; toners: number }[]>("cov_daily_totals", { p_fy: fy });
export const getDispatch = (fy: string) => rpc<Dispatch>("cov_dispatch_compare", { p_fy: fy });
