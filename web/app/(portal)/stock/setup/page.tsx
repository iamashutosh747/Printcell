import { revalidatePath } from "next/cache";
import { connection } from "next/server";
import ImportCard from "@/components/stock/ImportCard";
import { db } from "@/lib/stock/db";
import { qty } from "@/lib/stock/format";
import { getReportGroups, UNCLASSIFIED } from "@/lib/stock/queries";
import { requirePage, requireRole } from "@/lib/stock/session";

const SETTINGS = [
  { key: "default_lead_time_months", label: "Lead time (months)", help: "From placing an order to stock arriving" },
  { key: "default_safety_months", label: "Safety stock (months)", help: "Months of forecast kept as a buffer" },
  { key: "default_cover_months", label: "Order covers (months)", help: "Months of forecast each order should cover" },
  { key: "default_moq", label: "Minimum order qty", help: "Suggested quantities round up to this" },
  { key: "overstock_months", label: "Overstock above (months)", help: "More cover than this is flagged" },
];

async function saveSettings(formData: FormData) {
  "use server";
  await requireRole("full");
  const sql = db();
  for (const s of SETTINGS) {
    const v = Number(formData.get(s.key));
    if (!Number.isFinite(v) || v < 0) continue;
    await sql`insert into stock_app_setting (key, value) values (${s.key}, ${String(v)}) on conflict (key) do update set value = excluded.value`;
  }
  revalidatePath("/stock", "layout");
}

async function saveGroups(formData: FormData) {
  "use server";
  await requireRole("full");
  const picked = formData.getAll("group").map(String).filter(Boolean);
  const sql = db();
  if (picked.length) {
    await sql`insert into stock_app_setting (key, value) values ('report_groups', ${JSON.stringify(picked)})
              on conflict (key) do update set value = excluded.value`;
  } else {
    await sql`delete from stock_app_setting where key = 'report_groups'`;
  }
  revalidatePath("/stock", "layout");
}

export default async function SetupPage() {
  await connection(); // always read fresh counts, never prerender
  await requirePage("full");
  const sql = db();
  const settings = new Map((await sql`select key, value from stock_app_setting`).map((r) => [r.key as string, r.value as string]));
  const history = await sql`select id, kind, fiscal_year, file_name, row_count, status, to_char(imported_at, 'YYYY-MM-DD HH24:MI') as at from stock_import_batch order by id desc limit 15`;
  const [counts] = await sql`
    select count(*) filter (where coalesce(product_type, '') <> 'SV')::int as products,
           count(*) filter (where coalesce(product_type, '') <> 'SV' and group_name is null)::int as unclassified,
           (select count(*)::int from stock_gl_account) as gl,
           (select count(*)::int from stock_txn) as txns
    from stock_product`;

  const only = await getReportGroups();
  const groupCounts = await sql`
    select coalesce(group_name, ${UNCLASSIFIED}) as group_name, count(*)::int as n
    from stock_product where coalesce(product_type, '') <> 'SV' group by 1 order by 1`;

  return (
    <>
      <h1>Import and setup</h1>
      <p className="lead">
        Export each table from SQL Server as CSV and import it here. Importing a year&apos;s transactions again replaces that
        year, so you can re-import whenever you want fresh numbers. {qty(counts.txns)} transactions, {qty(counts.products)} products
        ({qty(counts.unclassified)} without a Group) and {qty(counts.gl)} GL accounts are loaded.
      </p>
      <div className="grid2">
        <ImportCard kind="transactions" askYear title="Stock transactions (dbo.Stock_Transaction)" help="One fiscal year per file. The year is detected from V_Miti; type it only to override." />
        <ImportCard kind="products" title="Product master (dbo.Product)" help="Adds new products and updates names and units. Your Group and Sub Group are kept." />
        <ImportCard kind="gl" title="GL master (dbo.General_Ledger)" help="Customer and supplier names, by Gl_Code." />
        <ImportCard kind="classification" title="Product classification" help="Your own Group and Sub Group per product (columns: Product Code, Group, Sub Group; optional Lead Time (months), Safety (months), Cover (months), MOQ). Blank cells keep what is saved." />
      </div>
      <p style={{ margin: "16px 0" }}><a className="button secondary" href="/stock/api/export/classification">Download current classification as CSV</a></p>

      <h2>Groups in the reports</h2>
      <form action={saveGroups} className="panel">
        <p className="muted small" style={{ margin: "0 0 12px" }}>
          Stock, Reorder, Sales and the portal card only cover the ticked Groups. Untick everything to show all products.
        </p>
        <div className="checks">
          {groupCounts.map((g) => (
            <label key={g.group_name} className="check">
              <input type="checkbox" name="group" value={g.group_name} defaultChecked={only ? only.includes(g.group_name) : true} />
              <span>{g.group_name}</span>
              <small className="muted">{qty(g.n)}</small>
            </label>
          ))}
        </div>
        <button type="submit" style={{ marginTop: 14 }}>Save groups</button>
      </form>

      <h2>Reorder defaults</h2>
      <form action={saveSettings} className="panel form">
        {SETTINGS.map((s) => (
          <label key={s.key} title={s.help}>
            {s.label}
            <input type="number" name={s.key} min="0" step="0.5" defaultValue={settings.get(s.key) ?? ""} style={{ width: 120 }} />
          </label>
        ))}
        <button type="submit">Save</button>
      </form>

      <h2>Recent imports</h2>
      <div className="table-wrap">
        <table>
          <thead><tr><th>When</th><th>What</th><th>Fiscal year</th><th>File</th><th className="num">Rows saved</th><th>Status</th></tr></thead>
          <tbody>
            {history.length === 0 && <tr><td colSpan={6} className="empty">Nothing imported yet.</td></tr>}
            {history.map((h) => (
              <tr key={h.id}><td>{h.at}</td><td>{h.kind}</td><td>{h.fiscal_year}</td><td>{h.file_name}</td><td className="num">{qty(h.row_count)}</td><td>{h.status}</td></tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
