"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { fromMonthIndex } from "@/lib/stock/bs";
import { db } from "@/lib/stock/db";
import { itemKey, lotBalance, supplierKey } from "@/lib/stock/pfi-match";
import { requireRole } from "@/lib/stock/session";

export type SaveLine = {
  id: string;
  skip: boolean;
  product_code: string | null;
  total: number; // the line's quantity in our stock unit
  lots: { month: number; qty: number }[];
  // A new stock item to create from this line; product_code is then its code.
  new_item?: { product_code: string; product_name: string; unit: string; group_name: string; lead_time_months: number | null } | null;
};
export type SavePayload = {
  invoiceId: string;
  supplier_name: string;
  invoice_no: string;
  status: "ordered" | "shipped";
  remember: boolean;
  lines: SaveLine[];
};

/** Saves a reviewed PFI: links each line to a product, remembers the links, and adds its lots to the pipeline. */
export async function savePfi(payload: SavePayload): Promise<{ error: string } | void> {
  await requireRole("full");
  const sql = db();
  const [inv] = await sql`select id, status from stock_supplier_invoice where id = ${payload.invoiceId}`;
  if (!inv) return { error: "This PFI no longer exists." };
  if (inv.status !== "draft") return { error: "This PFI was already saved to the pipeline." };
  const supplier = payload.supplier_name.trim();
  const invoiceNo = payload.invoice_no.trim();
  if (!supplier || !invoiceNo) return { error: "Supplier and PFI number are needed." };
  if (payload.status !== "ordered" && payload.status !== "shipped") return { error: "Choose ordered or shipped." };

  const dbLines = await sql`
    select id::text, line_no, supplier_item_code, description, qty::float8 as qty
    from stock_supplier_invoice_line where invoice_id = ${payload.invoiceId}`;
  const byId = new Map(dbLines.map((l) => [l.id as string, l]));
  const used = payload.lines.filter((l) => !l.skip);
  if (!used.length) return { error: "Every line is skipped, so there is nothing to add." };
  const codes = [...new Set(used.map((l) => l.product_code ?? ""))];
  const known = new Set((await sql`select product_code from stock_product where product_code in ${sql(codes)}`).map((r) => r.product_code));
  const newCodes = new Set<string>();
  for (const l of used) {
    const it = l.new_item;
    if (!it) continue;
    const n = `Line ${byId.get(l.id)?.line_no ?? "?"}`;
    const code = it.product_code?.trim();
    if (!code || code.length > 40) return { error: `${n}: the new item needs a product code.` };
    if (known.has(code)) return { error: `${n}: product code ${code} already exists. Pick that product or use another code.` };
    if (newCodes.has(code)) return { error: `${n}: product code ${code} is used for two new items.` };
    if (!it.product_name?.trim() || !it.unit?.trim()) return { error: `${n}: the new item needs a name and a unit.` };
    if (it.lead_time_months !== null && !(it.lead_time_months >= 0 && it.lead_time_months <= 24)) return { error: `${n}: lead time must be 0 to 24 months.` };
    if (l.product_code !== code) return { error: `${n}: reload the page and try again.` };
    newCodes.add(code);
    known.add(code);
  }

  for (const l of payload.lines) {
    const row = byId.get(l.id);
    if (!row) return { error: "The lines changed. Reload the page." };
    if (l.skip) continue;
    const n = `Line ${row.line_no}`;
    if (!l.product_code || !known.has(l.product_code)) return { error: `${n}: choose one of our products.` };
    if (!(l.total > 0)) return { error: `${n}: the quantity in our unit must be more than 0.` };
    if (!l.lots.length) return { error: `${n}: add at least one lot.` };
    for (const lot of l.lots) {
      if (!(lot.qty > 0)) return { error: `${n}: every lot needs a quantity above 0.` };
      if (!Number.isInteger(lot.month)) return { error: `${n}: every lot needs a month.` };
    }
    const diff = lotBalance(l.total, l.lots);
    if (diff !== 0) return { error: `${n}: the lots ${diff > 0 ? "are short by" : "are over by"} ${Math.abs(diff)}.` };
  }

  const key = supplierKey(supplier);
  await sql.begin(async (tx) => {
    for (const l of used) {
      const it = l.new_item;
      if (!it) continue;
      await tx`
        insert into stock_product (product_code, product_name, unit, product_type, group_name, lead_time_months)
        values (${it.product_code.trim()}, ${it.product_name.trim()}, ${it.unit.trim().toUpperCase()}, 'PO', ${it.group_name.trim() || null}, ${it.lead_time_months})`;
    }
    await tx`update stock_supplier_invoice set supplier_name = ${supplier}, invoice_no = ${invoiceNo}, status = 'open'
             where id = ${payload.invoiceId}`;
    for (const l of payload.lines) {
      const row = byId.get(l.id)!;
      if (l.skip) {
        await tx`update stock_supplier_invoice_line set product_code = null where id = ${l.id}`;
        continue;
      }
      const factor = l.total / row.qty; // our stock units per PFI unit, remembered for this supplier's next PFI
      await tx`update stock_supplier_invoice_line set product_code = ${l.product_code}, factor = ${factor} where id = ${l.id}`;
      for (const [i, lot] of l.lots.entries()) {
        const { fiscalYear, fiscalMonth } = fromMonthIndex(lot.month);
        await tx`
          insert into stock_pipeline_lot (invoice_line_id, product_code, lot_no, qty, expected_fiscal_year, expected_fiscal_month, status, note)
          values (${l.id}, ${l.product_code}, ${invoiceNo}, ${lot.qty}, ${fiscalYear}, ${fiscalMonth}, ${payload.status},
                  ${`PFI ${invoiceNo} line ${row.line_no}${l.lots.length > 1 ? `, lot ${i + 1} of ${l.lots.length}` : ""}`})`;
      }
      if (payload.remember) {
        await tx`
          insert into stock_supplier_item_map (supplier_key, supplier_item_code, product_code, factor)
          values (${key}, ${itemKey(row.supplier_item_code, row.description)}, ${l.product_code}, ${factor})
          on conflict (supplier_key, supplier_item_code)
          do update set product_code = excluded.product_code, factor = excluded.factor, updated_at = now()`;
      }
    }
  });
  revalidatePath("/stock", "layout");
  redirect(`/stock/pipeline?pfi_saved=${encodeURIComponent(invoiceNo)}`);
}

/** Throws away a draft PFI that has not been saved to the pipeline. */
export async function discardPfi(formData: FormData) {
  await requireRole("full");
  await db()`delete from stock_supplier_invoice where id = ${String(formData.get("id"))} and status = 'draft'`;
  revalidatePath("/stock/pipeline");
  redirect("/stock/pipeline");
}
