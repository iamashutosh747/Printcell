import { notFound } from "next/navigation";
import PfiReview, { type ReviewLine, type ReviewProduct } from "@/components/stock/PfiReview";
import { monthIndex, monthIndexLabel } from "@/lib/stock/bs";
import { db } from "@/lib/stock/db";
import { matchLine, supplierKey, type MapEntry } from "@/lib/stock/pfi-match";
import { getContext } from "@/lib/stock/queries";
import { requirePage } from "@/lib/stock/session";
import { discardPfi } from "./actions";

export default async function PfiReviewPage({ params }: PageProps<"/stock/pipeline/pfi/[id]">) {
  await requirePage("full");
  const { id } = await params;
  if (!/^\d+$/.test(id)) notFound();
  const sql = db();
  const [[inv], lines, products, settings, ctx] = await Promise.all([
    sql`select id::text, supplier_name, invoice_no, invoice_date::text, pdf_file, status, currency,
               printed_total_qty::float8 as printed_total_qty, note
        from stock_supplier_invoice where id = ${id}`,
    sql`select id::text, line_no, supplier_item_code, description, qty::float8 as qty, unit, unit_price::float8 as unit_price
        from stock_supplier_invoice_line where invoice_id = ${id} order by line_no`,
    sql<ReviewProduct[]>`
        select product_code, product_name, unit, coalesce(group_name, 'Unclassified') as group_name,
               lead_time_months::float8 as lead
        from stock_product where coalesce(product_type, '') <> 'SV' order by product_name`,
    sql`select value from stock_app_setting where key = 'default_lead_time_months'`,
    getContext(),
  ]);
  if (!inv) notFound();
  if (inv.status !== "draft") {
    return (
      <>
        <h1>PFI {inv.invoice_no}</h1>
        <p className="lead">This PFI is already in the <a href="/stock/pipeline">pipeline</a>.</p>
      </>
    );
  }

  const key = supplierKey(inv.supplier_name);
  const [mapRows, dupes, [codeRow]] = await Promise.all([
    sql<MapEntry[]>`select supplier_item_code, product_code, factor::float8 as factor from stock_supplier_item_map where supplier_key = ${key}`,
    sql`select invoice_no from stock_supplier_invoice
        where id <> ${id} and status <> 'draft' and lower(invoice_no) = lower(${inv.invoice_no})`,
    sql`select max(product_code::bigint)::float8 as max from stock_product where product_code ~ '^[0-9]{1,15}$'`,
  ]);
  const nextCode = codeRow?.max === null || codeRow?.max === undefined ? null : codeRow.max + 1;
  const groups = [...new Set(products.map((p) => p.group_name).filter((g) => g !== "Unclassified"))].sort();
  const remembered = new Map(mapRows.map((m) => [m.supplier_item_code, m]));
  const review: ReviewLine[] = lines.map((l) => ({
    id: l.id, line_no: l.line_no, item_code: l.supplier_item_code, description: l.description,
    qty: l.qty, unit: l.unit, unit_price: l.unit_price,
    match: matchLine({ item_code: l.supplier_item_code, description: l.description }, products, remembered),
  }));

  const now = ctx.currentMonth ?? monthIndex("2083-84", 1);
  const months = Array.from({ length: 15 }, (_, k) => now + k).map((m) => ({ value: m, label: monthIndexLabel(m) }));
  const defaultLead = Number(settings[0]?.value ?? 2);

  return (
    <>
      <h1>Review PFI</h1>
      <p className="lead">
        Read from <strong>{inv.pdf_file}</strong>. Check each line is linked to the right product, convert the PFI unit to our stock unit
        where they differ, and split each line into lots by the month you expect them. Nothing reaches the pipeline until you save.
      </p>
      {dupes.length > 0 && <p className="notice">A PFI numbered {inv.invoice_no} is already in the pipeline. Discard this one if it is the same invoice.</p>}
      {inv.note && <p className="notice">Note from reading the PDF: {inv.note}</p>}
      <PfiReview
        invoice={{ id: inv.id, supplier_name: inv.supplier_name ?? "", invoice_no: inv.invoice_no, invoice_date: inv.invoice_date,
          currency: inv.currency, printed_total_qty: inv.printed_total_qty }}
        lines={review}
        products={products}
        months={months}
        now={now}
        defaultLead={defaultLead}
        nextCode={nextCode}
        groups={groups}
      />
      <form action={discardPfi} style={{ marginTop: 12 }}>
        <input type="hidden" name="id" value={inv.id} />
        <button className="secondary" type="submit">Discard this PFI</button>
      </form>
    </>
  );
}
