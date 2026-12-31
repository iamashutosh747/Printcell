// The DPR screen rules, carried over from the old app. Statuses themselves are decided by the database sync.
export const STATUSES = ["Black", "Gray", "Blue", "Red", "Yellow", "Green"] as const;
export type Status = (typeof STATUSES)[number];
export const WHEN_ORDER = ["Overdue", "Today", "Tomorrow"] as const;
export type When = (typeof WHEN_ORDER)[number];
export const NO_AGENT = "__none";

export type Customer = {
  gl_code: string; customer_name: string; total_due: number; total_pdc: number; lbs: number | null; lbp: number | null;
  credit_days: number | null; payment_term: string | null; over_credit: number; over_credit_30: number; net_over_credit: number; net_over_credit_30: number;
  overdue_pdc_count: number; status: Status; agent_name: string | null;
};
export type Bill = { gl_code: string; v_no: string | null; v_date: string; age: number | null; amount: number };
/** "pc" is Print Cell, "biz" is Biz Print; each has its own books and its own sent marks. */
export type Company = "pc" | "biz";
export type CompanyFilter = "all" | Company;
export const COMPANY: Record<Company, string> = { pc: "Print Cell", biz: "Biz Print" };
export const companyText = (c: CompanyFilter) => (c === "all" ? "Print Cell and Biz Print" : COMPANY[c]);

export type Cheque = {
  company?: Company;
  class_name?: string | null; // Biz Print only; Print Cell records no class
  gl_code: string; v_number: string; cheque_no: string | null; cheque_date: string; age: number | null; amount: number;
  customer_name: string | null; agent_name: string | null; sent: boolean;
};
export type SentCheque = {
  company?: Company; gl_code?: string; class_name?: string | null;
  v_number: string; sent_date: string; customer_name: string | null; cheque_no: string | null; cheque_date: string;
  amount: number; agent_name: string | null;
};
export type Report = {
  role: "full" | "pdc" | "agent"; can_export: boolean; today: string; report_date: string | null; refreshed_at: string | null;
  customers: Customer[]; bills: Bill[]; pdcs: Cheque[];
};

const two = new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const none = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });
export function money(n: number | string | null | undefined): string {
  if (n === null || n === undefined || n === "") return "–";
  const v = Number(n);
  return v < 0 ? `(${two.format(-v)})` : two.format(v);
}
/** Lakh and crore for the status tiles. */
export function short(n: number): string {
  const v = Math.abs(n || 0);
  const s = v >= 1e7 ? (v / 1e7).toFixed(2) + " Cr" : v >= 1e5 ? (v / 1e5).toFixed(1) + " L" : none.format(v);
  return n < 0 ? `(${s})` : s;
}
export const plural = (n: number, one: string, many = one + "s") => `${n} ${n === 1 ? one : many}`;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export function fmtDate(d: string | null | undefined, shortYear = false): string {
  if (!d) return "–";
  const [y, m, day] = d.split("-");
  return `${day}-${MONTHS[+m - 1]}-${shortYear ? y.slice(2) : y}`;
}
export function addDays(d: string, n: number): string {
  const t = new Date(d + "T00:00:00Z");
  t.setUTCDate(t.getUTCDate() + n);
  return t.toISOString().slice(0, 10);
}
export const sum = <T,>(list: T[], f: (r: T) => unknown = (r) => (r as { amount?: unknown }).amount) =>
  list.reduce((s, r) => s + Number(f(r) || 0), 0);
export const slugify = (s: string) => s.replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "").toLowerCase();

export function groupByGl<T extends { gl_code: string }>(list: T[]): Map<string, T[]> {
  const out = new Map<string, T[]>();
  for (const r of list) {
    const k = String(r.gl_code);
    if (!out.has(k)) out.set(k, []);
    out.get(k)!.push(r);
  }
  return out;
}

export function reason(c: Customer): string {
  switch (c.status) {
    case "Black": return `${plural(c.overdue_pdc_count, "cheque")} past due date, and ${money(c.net_over_credit_30)} past credit + 30 days not covered by PDC.`;
    case "Gray": return `${plural(c.overdue_pdc_count, "cheque")} past due date.`;
    case "Blue": return `${money(c.net_over_credit_30)} past credit + 30 days not covered by PDC.`;
    case "Red": return `${money(c.net_over_credit)} past credit days not covered by PDC.`;
    case "Yellow": return `PDC covers overdue bills, but the oldest bill is ${c.lbp} days old (credit ${c.credit_days} days).`;
    default: return Number(c.total_due) <= 2500 ? "Dues are Rs 2,500 or less." : "Within credit terms.";
  }
}

export type Band = "ok" | "warn" | "bad";
export function billBand(age: number | null, creditDays: number | null): Band | null {
  const cd = Number(creditDays || 0);
  return age == null ? null : age > cd + 30 ? "bad" : age > cd ? "warn" : "ok";
}

export const agentMatch = (row: { agent_name: string | null }, agent: string) =>
  !agent || (agent === NO_AGENT ? !row.agent_name : row.agent_name === agent);
export const agentNames = (rows: { agent_name: string | null }[]) =>
  [...new Set(rows.map((r) => r.agent_name).filter((n): n is string => Boolean(n)))].sort((a, b) => a.localeCompare(b));

export type Sort = "risk" | "due" | "name";
export const SORTS: Record<Sort, string> = { risk: "Worst status first", due: "Highest dues first", name: "A to Z" };
const byName = (a: string, b: string) => a.localeCompare(b, undefined, { sensitivity: "base" });

export function filterCustomers(list: Customer[], f: { status: Status | "All"; agent: string; q: string; sort: Sort }): Customer[] {
  const q = f.q.trim().toLowerCase();
  return list
    .filter((c) => (f.status === "All" || c.status === f.status) && agentMatch(c, f.agent) &&
      (!q || (c.customer_name || "").toLowerCase().includes(q) || String(c.gl_code).toLowerCase().includes(q)))
    .sort((a, b) => f.sort === "due" ? Number(b.total_due) - Number(a.total_due)
      : f.sort === "risk" ? STATUSES.indexOf(a.status) - STATUSES.indexOf(b.status) || Number(b.total_due) - Number(a.total_due)
      : byName(String(a.customer_name), String(b.customer_name)));
}

/** What one sent tick covers. A Biz Print voucher splits by customer and agent, so each part is ticked alone. */
export const chequeKey = (p: { company?: Company; v_number: string; gl_code?: string; agent_name: string | null }) =>
  p.company === "biz" ? `biz|${p.v_number}|${p.gl_code}|${p.agent_name}` : `pc|${p.v_number}`;

/** Which "cheques to send" bucket a cheque is in; null when it is dated after tomorrow. */
export function chequeWhen(p: { age: number | null }): When | null {
  if (p.age === null || p.age === undefined) return null;
  return p.age > 0 ? "Overdue" : p.age === 0 ? "Today" : p.age === -1 ? "Tomorrow" : null;
}
export const chequeWindow = (pdcs: Cheque[]) =>
  pdcs.filter((p) => chequeWhen(p)).sort((a, b) =>
    byName(String(a.customer_name || ""), String(b.customer_name || "")) ||
    String(a.cheque_no || a.v_number || "").localeCompare(String(b.cheque_no || b.v_number || ""), undefined, { numeric: true }) ||
    String(a.cheque_date).localeCompare(String(b.cheque_date)));

export function matchesTerms(parts: (string | null)[], q: string): boolean {
  const hay = parts.join(" ").toLowerCase();
  return q.trim().toLowerCase().split(/\s+/).filter(Boolean).every((t) => hay.includes(t));
}
