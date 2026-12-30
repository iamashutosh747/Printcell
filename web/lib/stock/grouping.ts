export type Grouped<T> = { group: string; subs: { sub: string; items: T[] }[] }[];

/** Groups rows by Group, then Sub Group, keeping the order rows arrive in within each. */
export function groupBy<T extends { group_name: string; sub_group: string }>(rows: T[]): Grouped<T> {
  const out: Grouped<T> = [];
  const gIndex = new Map<string, Grouped<T>[number]>();
  for (const r of rows) {
    let g = gIndex.get(r.group_name);
    if (!g) { g = { group: r.group_name, subs: [] }; gIndex.set(r.group_name, g); out.push(g); }
    let s = g.subs.find((x) => x.sub === r.sub_group);
    if (!s) { s = { sub: r.sub_group, items: [] }; g.subs.push(s); }
    s.items.push(r);
  }
  out.sort((a, b) => a.group.localeCompare(b.group));
  for (const g of out) g.subs.sort((a, b) => a.sub.localeCompare(b.sub));
  return out;
}

/** A unit for a subtotal row, or null when the rows mix units (adding KG to PCS means nothing). */
export function commonUnit(rows: { unit: string | null }[]): string | null | undefined {
  const units = new Set(rows.map((r) => (r.unit ?? "").replace(/\.$/, "").toUpperCase()));
  if (units.size !== 1) return null;
  const u = [...units][0];
  return u === "" ? undefined : u;
}
