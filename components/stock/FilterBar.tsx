import type { Filters } from "@/lib/stock/queries";

type Option = { value: string; label: string };

export default function FilterBar({
  filters, groups, customers, extra, action,
}: {
  filters: Filters;
  groups: { group_name: string; sub_group: string }[];
  customers?: { gl_code: string; gl_name: string }[];
  extra?: { name: string; label: string; value?: string; options: Option[] }[];
  action?: string;
}) {
  const groupNames = [...new Set(groups.map((g) => g.group_name))];
  const subs = [...new Set(groups.filter((g) => !filters.group || g.group_name === filters.group).map((g) => g.sub_group))];
  return (
    <form className="filters" method="get" action={action}>
      <label>
        Group
        <select name="group" defaultValue={filters.group ?? ""}>
          <option value="">All groups</option>
          {groupNames.map((g) => <option key={g} value={g}>{g}</option>)}
        </select>
      </label>
      <label>
        Sub Group
        <select name="sub" defaultValue={filters.sub ?? ""}>
          <option value="">All sub groups</option>
          {subs.map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
      </label>
      {customers && (
        <label>
          Customer
          <select name="customer" defaultValue={filters.customer ?? ""}>
            <option value="">All customers</option>
            {customers.map((c) => <option key={c.gl_code} value={c.gl_code}>{c.gl_name}</option>)}
          </select>
        </label>
      )}
      {extra?.map((e) => (
        <label key={e.name}>
          {e.label}
          <select name={e.name} defaultValue={e.value ?? ""}>
            {e.options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
        </label>
      ))}
      <label>
        Product
        <input type="search" name="q" placeholder="Name or code" defaultValue={filters.q ?? ""} />
      </label>
      <button type="submit">Apply</button>
      <a className="button secondary" href={action ?? "?"}>Clear</a>
    </form>
  );
}
