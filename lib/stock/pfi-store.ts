import "server-only";
import { db } from "./db";
import type { Pfi } from "./pfi";

/** Saves a PFI that was just read as a draft, waiting for review. Returns its id. */
export async function saveDraft(pfi: Pfi, fileName: string): Promise<string> {
  return db().begin(async (tx) => {
    const [inv] = await tx`
      insert into stock_supplier_invoice (supplier_name, invoice_no, invoice_date, pdf_file, status, currency, printed_total_qty, note)
      values (${pfi.supplier_name}, ${pfi.invoice_no}, ${validDate(pfi.invoice_date)}, ${fileName}, 'draft',
              ${pfi.currency}, ${pfi.printed_total_qty}, ${pfi.note})
      returning id::text`;
    for (const [i, l] of pfi.lines.entries()) {
      await tx`
        insert into stock_supplier_invoice_line (invoice_id, line_no, supplier_item_code, description, qty, unit, unit_price)
        values (${inv.id}, ${i + 1}, ${l.item_code}, ${l.description}, ${l.quantity}, ${l.unit}, ${l.unit_price})`;
    }
    return inv.id as string;
  });
}

function validDate(s: string | null): string | null {
  return s && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s)) ? s : null;
}
