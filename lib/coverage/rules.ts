// Coverage screen rules, carried over from the old dashboard. Usage itself is worked out in the database.
export type Machine = {
  serial: string; model: string; customer: string | null; territory: string | null;
  bw_clicks: number; color_clicks: number; total_clicks: number;
  toner_k: number; toner_c: number; toner_m: number; toner_y: number;
  first_day: string; last_day: string; days: number; last_history: string | null;
};
export type Fy = { code: string; label: string; start: string; end: string };
export type Dashboard = { machines: Machine[]; scope_total: number; fys: Fy[]; updated: string | null };
export type Day = {
  day: string; bw_d: number; col_d: number;
  coverage_k: number | null; coverage_c: number | null; coverage_m: number | null; coverage_y: number | null;
  toner_k: number | null; toner_c: number | null; toner_m: number | null; toner_y: number | null;
};
export type MachineDays = { machine: { serial: string; model: string; customer: string | null } | null; days: Day[] };
export type DispatchRow = {
  group_id: number; cost_centre: string; machines: string; n: number; nodata: number;
  part: string; issued: number; expected: number; expected_now: number; excess: number; status: string;
};
export type Dispatch = { fy: string; from: string; cutoff: string; rows: DispatchRow[] };
export type Line = { part: string; issued: number; expected: number; expected_now: number; excess: number; status: string };
export type Cust = { id: number; name: string; machines: string; status: string; lines: Line[] };

export type Period = "last" | "current" | "both";
export function resolveFy<T extends { code: string; start: string; end: string }>(param: string | undefined, fys: T[], today = new Date().toISOString().slice(0, 10)) {
  const current = fys.find((f) => f.start <= today && today <= f.end) ?? fys[fys.length - 1];
  const last = fys[fys.indexOf(current) - 1];
  const key: Period = param === "last" || param === "both" ? param : "current";
  const codes = key === "both" ? fys.map((f) => f.code) : key === "last" ? (last ? [last.code] : []) : [current.code];
  return { key, codes, current, last };
}

export const fmt = (n: number | null | undefined, d = 0) =>
  n == null ? "–" : n.toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });
export const modelName = (m: string) => m.replace(/_Ver\d+\w*$/, "").replace(/_/g, " ");
/** A machine whose newest daily reading is over a week old has stopped reporting, so its usage is undercounted. */
export const isStale = (d: string | null, now = Date.now()) => !d || now - new Date(d).getTime() > 7 * 86400000;

export const STATUS_ORDER = ["RED", "AMBER", "GREEN", "NO PORTAL DATA", "NOT ON PORTAL"] as const;
const rank = (s: string) => (STATUS_ORDER as readonly string[]).indexOf(s);
const over = (c: Cust) => c.lines.reduce((s, l) => s + Math.max(0, l.excess), 0);

/** One entry per customer, worst status first, then by how much is over. */
export function groupDispatch(rows: DispatchRow[]): Cust[] {
  const groups = new Map<number, DispatchRow[]>();
  for (const r of rows) groups.set(r.group_id, [...(groups.get(r.group_id) ?? []), r]);
  return [...groups.values()]
    .map((g) => ({
      id: g[0].group_id, name: g[0].cost_centre.replace(/^KM\s*-\s*/i, ""), machines: g[0].machines,
      status: g.map((r) => r.status).sort((a, b) => rank(a) - rank(b))[0],
      lines: g.map((r) => ({ part: r.part, issued: Number(r.issued), expected: Number(r.expected), expected_now: Number(r.expected_now), excess: Number(r.excess), status: r.status })),
    }))
    .sort((a, b) => rank(a.status) - rank(b.status) || over(b) - over(a) || a.name.localeCompare(b.name));
}
