import Papa from "papaparse";
import { db } from "@/lib/stock/db";
import { currentUser } from "@/lib/stock/session";

/** The product classification as CSV, in the same shape the classification import reads. */
export async function GET() {
  if (!(await currentUser())) return new Response("Not signed in", { status: 401 });
  const rows = await db()`
    select p.product_code, p.product_name, p.unit,
           coalesce(s.stock_qty, 0)::float8 as stock,
           p.group_name, p.sub_group, p.lead_time_months::float8 as lead, p.safety_months::float8 as safety,
           p.cover_months::float8 as cover, p.moq::float8 as moq
    from stock_product p left join stock_v_balance s on s.product_code = p.product_code
    where coalesce(p.product_type, '') <> 'SV'
    order by p.group_name nulls last, p.sub_group nulls last, p.product_name`;
  const csv = Papa.unparse({
    fields: ["Product Code", "Product Name", "Unit", "Stock now", "Group", "Sub Group", "Lead Time (months)", "Safety (months)", "Cover (months)", "MOQ"],
    data: rows.map((r) => [r.product_code, r.product_name, r.unit, r.stock, r.group_name, r.sub_group, r.lead, r.safety, r.cover, r.moq]),
  });
  return new Response("﻿" + csv, {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": 'attachment; filename="product_classification.csv"' },
  });
}
