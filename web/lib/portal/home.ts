// Shapes returned by the portal_home() and drill-down database functions, and the Stock home route.
import { addDays, occurrences, state, type Rule } from "@/lib/tasks/rules";

export type HomeTask = { id: string; name: string; company: string | null; rule: Rule; start_date: string; active: boolean };
export type HomeCompletion = { task_id: string; due_date: string; status: string; admin_note: string | null };
export type TaskOcc = { task: HomeTask; due: string; from: string; completion: HomeCompletion | null };
export type Call = {
  id: number; type: string; status: string; customer: string; from: string | null; to: string | null;
  address: string | null; contact: string | null; phone: string | null; problem: string | null; engineers: string | null;
};
export type CovRow = { cost_centre: string; part: string; issued: number; expected: number; excess: number; status: "RED" | "AMBER" };
export type Cheques = { overdue: number; today: number; tomorrow: number };
export type Home = {
  today: string;
  tasks?: { is_admin: boolean; tasks: HomeTask[]; completions: HomeCompletion[]; to_review: number | null };
  csrc?: { role: string; calls: Call[]; overdue_calls: number; visits_due: number | null };
  dpr?: { role: string; agent: string | null; report_date: string | null; statuses: { status: string; n: number; due: number }[] | null; cheques: Cheques | null };
  coverage?: { fy: string; cutoff: string | null; rows: CovRow[] };
};
export type DprCustomer = {
  gl_code: string; name: string; agent: string | null; status: string; total_due: number; total_pdc: number; lbp: number | null;
  credit_days: number | null; net_over_credit: number; net_over_credit_30: number; overdue_pdc_count: number;
};
export type Cheque = { customer: string; gl_code: string; cheque_no: string | null; cheque_date: string | null; amount: number };
export type StockItem = {
  code: string; name: string; unit: string | null; group: string; sub: string | null; status: "Order now" | "Order soon";
  stock: number; qty: number; need: string | null; order_by: string | null; months_late: number;
};
export type Stock = { as_of: string | null; counts: Record<string, number>; items: StockItem[]; total: number };
export type StockState = { loading: true } | { error: string } | Stock;

/** The Tasks app's Today page, reduced to what the card shows: late (newest first), due now, and waiting. */
export function taskState(t: NonNullable<Home["tasks"]>, today: string) {
  const occ = occurrences(t.tasks, t.completions, addDays(today, -45), addDays(today, 7));
  const late: TaskOcc[] = [], due: TaskOcc[] = [], waiting: TaskOcc[] = [];
  for (const o of occ) {
    const s = state(o, today);
    if (o.due < today) {
      if (s === "overdue" || s === "returned") late.push(o);
      else if (s === "submitted") waiting.push(o);
    } else if (o.from <= today) {
      if (s === "submitted") waiting.push(o);
      else if (s !== "approved") due.push(o);
    }
  }
  late.sort((a, b) => (a.due < b.due ? 1 : -1));
  return { late, due, waiting };
}

export type CovGroup = { name: string; rows: CovRow[]; red: CovRow[]; excess: number };
/** Cost centres over-supplied (any red part), worst first, and those only worth watching. */
export function covGroups(rows: CovRow[]) {
  const groups = new Map<string, CovGroup>();
  for (const r of rows) {
    const g = groups.get(r.cost_centre) ?? { name: r.cost_centre.replace(/^KM\s*-\s*/i, ""), rows: [], red: [], excess: 0 };
    g.rows.push(r);
    if (r.status === "RED") { g.red.push(r); g.excess += Number(r.excess); }
    groups.set(r.cost_centre, g);
  }
  const all = [...groups.values()];
  return { red: all.filter((g) => g.red.length).sort((a, b) => b.excess - a.excess), watch: all.filter((g) => !g.red.length) };
}
