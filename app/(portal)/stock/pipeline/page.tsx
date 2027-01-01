import { revalidatePath } from "next/cache";
import { fromMonthIndex, monthIndex, monthIndexLabel } from "@/lib/stock/bs";
import { db } from "@/lib/stock/db";
import { qty } from "@/lib/stock/format";
import { getContext } from "@/lib/stock/queries";
import { allows, requirePage, requireRole } from "@/lib/stock/session";
import Figures from "@/components/stock/Figures";
import { Card, HBars } from "@/components/dash";
import PfiUpload from "@/components/stock/PfiUpload";
import { redirect } from "next/navigation";
import { fromText } from "@/lib/stock/pfi";
import { parseLines } from "@/lib/stock/pfi-text";
import { saveDraft } from "@/lib/stock/pfi-store";

async function addLot(formData: FormData) {
  "use server";
  await requireRole("full");
  const code = String(formData.get("product") ?? "").split(" · ")[0].trim();
  const quantity = Number(formData.get("qty"));
  const month = Number(formData.get("month"));
  if (!code || !(quantity > 0) || !Number.isFinite(month)) throw new Error("Product, quantity and month are required");
  const { fiscalYear, fiscalMonth } = fromMonthIndex(month);
  await db()`
    insert into stock_pipeline_lot (product_code, lot_no, qty, expected_fiscal_year, expected_fiscal_month, status, note)
    values (${code}, ${String(formData.get("lot") ?? "") || null}, ${quantity}, ${fiscalYear}, ${fiscalMonth},
            ${String(formData.get("status") ?? "ordered")}, ${String(formData.get("note") ?? "") || null})`;
  revalidatePath("/stock", "layout");
}

/** Lines pasted from a PFI (copied from the PDF or from Excel) become a draft PFI, reviewed like an uploaded one. */
async function pastePfi(formData: FormData) {
  "use server";
  await requireRole("full");
  const supplier = String(formData.get("supplier") ?? "").trim();
  const invoiceNo = String(formData.get("invoice_no") ?? "").trim();
  const lines = parseLines(String(formData.get("lines") ?? ""));
  if (!supplier || !invoiceNo) redirect(`/stock/pipeline?pfi_error=${encodeURIComponent("Enter the supplier and the PFI number with the pasted lines.")}`);
  if (!lines.length) redirect(`/stock/pipeline?pfi_error=${encodeURIComponent("No lines with a description and a quantity were found in what you pasted. Each line needs both.")}`);
  const id = await saveDraft(fromText({ supplier_name: supplier, invoice_no: invoiceNo, invoice_date: null, currency: null, printed_total_qty: null, lines }, null), "pasted lines");
  redirect(`/stock/pipeline/pfi/${id}`);
}

async function setStatus(formData: FormData) {
  "use server";
  await requireRole("full");
  const id = Number(formData.get("id"));
  const status = String(formData.get("status"));
  if (status === "delete") await db()`delete from stock_pipeline_lot where id = ${id}`;
  else await db()`update stock_pipeline_lot set status = ${status} where id = ${id}`;
  revalidatePath("/stock", "layout");
}

export default async function PipelinePage({ searchParams }: PageProps<"/stock/pipeline">) {
  const sp = await searchParams;
  const showClosed = sp.closed === "1";
  const user = await requirePage("stock");
  const canEdit = allows(user, "full");
  const ctx = await getContext();
  const sql = db();
  const pfiError = typeof sp.pfi_error === "string" ? sp.pfi_error : null;
  const pfiSaved = typeof sp.pfi_saved === "string" ? sp.pfi_saved : null;
  const [products, drafts, lots] = await Promise.all([sql`
    select product_code, product_name from stock_product where coalesce(product_type, '') <> 'SV' order by product_name`,
  canEdit ? sql`
    select i.id::text, i.supplier_name, i.invoice_no, i.pdf_file, i.created_at, count(l.id)::int as lines
    from stock_supplier_invoice i left join stock_supplier_invoice_line l on l.invoice_id = i.id
    where i.status = 'draft' group by i.id order by i.created_at desc` : Promise.resolve([]),
  sql`
    select l.id, l.product_code, p.product_name, p.unit, l.lot_no, l.qty::float8 as qty, l.expected_fiscal_year as fy,
           l.expected_fiscal_month as fm, l.status, l.note
    from stock_pipeline_lot l join stock_product p on p.product_code = l.product_code
    where ${showClosed ? sql`true` : sql`l.status in ('ordered', 'shipped')`}
    order by l.expected_fiscal_year, l.expected_fiscal_month, p.product_name`]);
  const start = ctx.currentMonth ?? monthIndex("2083-84", 1);
  const months = Array.from({ length: 12 }, (_, k) => start + k);

  const open = lots.filter((l) => l.status === "ordered" || l.status === "shipped");
  const due = open.map((l) => monthIndex(l.fy, l.fm));
  const now = ctx.currentMonth ?? 0;
  const byMonth = [...due.reduce((m, i) => m.set(i, (m.get(i) ?? 0) + 1), new Map<number, number>())].sort((a, b) => a[0] - b[0]);

  return (
    <>
      <h1>Pipeline</h1>
      <p className="lead">
        Stock ordered from suppliers, split into lots by the month each lot is expected. Open lots (ordered or shipped) are added
        to projected stock in the reorder plan. Mark a lot received once its purchase bill is posted in SQL Server, so it is not counted twice.
        Import a supplier&apos;s PFI to add all its lines at once, or add a single lot by hand.
      </p>
      <Figures items={[
        { label: "Open lots", value: qty(open.length), note: "Ordered or shipped" },
        { label: "Products on the way", value: qty(new Set(open.map((l) => l.product_code)).size) },
        { label: "Due this month", value: qty(due.filter((i) => i === now).length), note: "Lots" },
        { label: "Late", value: qty(due.filter((i) => i < now).length), note: "Expected before this month" },
      ]} />
      {byMonth.length > 0 && (
        <div className="d-cards">
          <Card title="Open lots by expected month" wide>
            <HBars rows={byMonth.map(([i, n]) => ({ label: monthIndexLabel(i), value: n, text: qty(n), color: i < now ? "var(--bad)" : undefined }))} />
          </Card>
        </div>
      )}
      {pfiError && <p className="notice" role="alert">{pfiError}</p>}
      {pfiSaved && <p className="notice ok-notice" role="status">PFI {pfiSaved} is now in the pipeline.</p>}
      {canEdit && <section className="panel band">
        <h2>Import a PFI</h2>
        <p className="small muted" style={{ marginBottom: 12 }}>
          Upload the proforma invoice PDF. Its lines are read and matched to our products; you then confirm each link, check the
          quantities and split them into lots by month before anything is added.
        </p>
        <PfiUpload />
        <details className="pfi-paste">
          <summary>Or paste the lines (for scanned PDFs, or straight from Excel)</summary>
          <form action={pastePfi} className="form">
            <label style={{ flex: "1 1 240px" }}>Supplier<input name="supplier" required /></label>
            <label>PFI number<input name="invoice_no" required style={{ width: 170 }} /></label>
            <label style={{ flexBasis: "100%" }}>
              Lines, one per row: description, quantity and unit (code and rate are optional)
              <textarea name="lines" required rows={7} placeholder={"Thermal CTP Plate D50 1030 x 820 x 0.30\t1200\tSQM\t3.85\nCTP Developer D50 25L\t40\tCAN"} />
            </label>
            <button type="submit">Read pasted lines</button>
          </form>
        </details>
        {drafts.length > 0 && <div className="pfi-drafts small">
          <strong>Waiting for review</strong>
          <ul>{drafts.map((d) => (
            <li key={d.id}><a href={`/stock/pipeline/pfi/${d.id}`}>{d.supplier_name ?? "Supplier"}, PFI {d.invoice_no}</a> <span className="muted">({d.lines} lines, {d.pdf_file})</span></li>
          ))}</ul>
        </div>}
      </section>}
      {canEdit && <h2>Add a lot by hand</h2>}
      {canEdit && <form action={addLot} className="panel band form">
        <label style={{ flex: "1 1 320px" }}>
          Product
          <input name="product" list="products" required placeholder="Type a name or code" />
          <datalist id="products">
            {products.map((p) => <option key={p.product_code} value={`${p.product_code} · ${p.product_name}`} />)}
          </datalist>
        </label>
        <label>Quantity<input name="qty" type="number" step="any" min="0" required style={{ width: 110 }} /></label>
        <label>Expected in
          <select name="month" defaultValue={start + 1}>
            {months.map((m) => <option key={m} value={m}>{monthIndexLabel(m)}</option>)}
          </select>
        </label>
        <label>Lot / invoice no<input name="lot" style={{ width: 140 }} /></label>
        <label>Status
          <select name="status" defaultValue="ordered"><option value="ordered">Ordered</option><option value="shipped">Shipped</option></select>
        </label>
        <label style={{ flex: "1 1 160px" }}>Note<input name="note" /></label>
        <button type="submit">Add lot</button>
      </form>}
      <p className="small"><a href={showClosed ? "/stock/pipeline" : "/stock/pipeline?closed=1"}>{showClosed ? "Show open lots only" : "Show received and cancelled lots too"}</a></p>
      <div className="table-wrap">
        <table>
          <thead><tr><th>Expected</th><th>Code</th><th>Product</th><th className="num">Qty</th><th>Lot</th><th>Status</th><th>Note</th><th></th></tr></thead>
          <tbody>
            {lots.length === 0 && <tr><td colSpan={8} className="empty">No lots yet.</td></tr>}
            {lots.map((l) => {
              const idx = monthIndex(l.fy, l.fm);
              return (
                <tr key={l.id}>
                  <td className={idx < (ctx.currentMonth ?? 0) && (l.status === "ordered" || l.status === "shipped") ? "neg" : ""}>{monthIndexLabel(idx)}</td>
                  <td>{l.product_code}</td>
                  <td className="name">{l.product_name}</td>
                  <td className="num">{qty(l.qty)} <span className="muted small">{l.unit}</span></td>
                  <td>{l.lot_no}</td>
                  <td style={{ textTransform: "capitalize" }}>{l.status}</td>
                  <td className="small">{l.note}</td>
                  <td>
                    {canEdit && <form action={setStatus} style={{ display: "flex", gap: 4 }}>
                      <input type="hidden" name="id" value={l.id} />
                      {l.status === "ordered" && <button className="secondary" name="status" value="shipped">Shipped</button>}
                      {(l.status === "ordered" || l.status === "shipped") && <button className="secondary" name="status" value="received">Received</button>}
                      {(l.status === "ordered" || l.status === "shipped") && <button className="secondary" name="status" value="cancelled">Cancel</button>}
                      {(l.status === "received" || l.status === "cancelled") && <button className="secondary" name="status" value="delete">Delete</button>}
                    </form>}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="muted small" style={{ marginTop: 10 }}>Overdue open lots (red month) count as arriving this month in the reorder plan.</p>
    </>
  );
}
