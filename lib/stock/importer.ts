import { db } from "./db";
import {
  detectFiscalYear, mapClassification, mapGl, mapProduct, mapTransaction,
  type MapResult,
} from "./mappers";
import type { RawRow } from "./values";

export const IMPORT_KINDS = ["transactions", "products", "gl", "classification"] as const;
export type ImportKind = (typeof IMPORT_KINDS)[number];

export type ImportPayload = {
  /** 1-based. Batch 1 of a transactions import replaces the whole fiscal year. */
  batch?: number;
  total_batches?: number;
  /** Returned by batch 1; send it with the later batches of the same import. */
  import_batch_id?: number;
  fiscal_year?: string;
  file_name?: string;
  rows: RawRow[];
};

export type ImportResult = {
  import_batch_id: number;
  fiscal_year?: string;
  received: number;
  written: number;
  rejected: { row: number; error: string }[];
  unknown_products?: number;
};

const CHUNK = 1000;

function chunks<T>(items: T[], size = CHUNK): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

function split<T>(rows: RawRow[], map: (r: RawRow) => MapResult<T>, offset: number) {
  const ok: T[] = [];
  const rejected: { row: number; error: string }[] = [];
  rows.forEach((r, i) => {
    const res = map(r);
    if ("error" in res) rejected.push({ row: offset + i + 1, error: res.error });
    else ok.push(res.record);
  });
  return { ok, rejected };
}

/** Last row wins when the same key appears twice in one upload. */
function dedupe<T>(records: T[], key: (r: T) => string): T[] {
  const m = new Map<string, T>();
  for (const r of records) m.set(key(r), r);
  return [...m.values()];
}

const FY_PATTERN = /^\d{4}-\d{2}$/;

export async function runImport(kind: ImportKind, p: ImportPayload): Promise<ImportResult> {
  if (!Array.isArray(p.rows)) throw new ImportError("rows must be an array");
  const sql = db();
  const batch = Number(p.batch ?? 1);
  const total = Number(p.total_batches ?? 1);
  const offset = Number((p as { row_offset?: number }).row_offset ?? 0);

  let fiscalYear = p.fiscal_year?.trim() || undefined;
  if (kind === "transactions") {
    if (!fiscalYear) {
      if (batch !== 1) throw new ImportError("fiscal_year is required after batch 1");
      fiscalYear = detectFiscalYear(p.rows) ?? undefined;
    }
    if (!fiscalYear || !FY_PATTERN.test(fiscalYear)) {
      throw new ImportError("fiscal_year (for example 2083-84) is required and could not be detected");
    }
  }

  let batchId = p.import_batch_id;
  if (batch === 1 || !batchId) {
    const [row] = await sql`
      insert into stock_import_batch (kind, fiscal_year, file_name)
      values (${kind}, ${fiscalYear ?? null}, ${p.file_name ?? null})
      returning id`;
    batchId = Number(row.id);
  }

  const result: ImportResult = { import_batch_id: batchId, fiscal_year: fiscalYear, received: p.rows.length, written: 0, rejected: [] };

  await sql.begin(async (tx) => {
    if (kind === "transactions") {
      const fy = fiscalYear!;
      if (batch === 1) await tx`delete from stock_txn where fiscal_year = ${fy}`;
      const { ok, rejected } = split(p.rows, (r) => mapTransaction(r, fy), offset);
      result.rejected = rejected;
      for (const part of chunks(ok.map((r) => ({ ...r, import_batch_id: batchId })))) {
        const res = await tx`
          insert into stock_txn ${tx(part)}
          on conflict (fiscal_year, source, v_no, s_no) do nothing`;
        result.written += res.count;
      }
    } else if (kind === "products") {
      const { ok, rejected } = split(p.rows, mapProduct, offset);
      result.rejected = rejected;
      for (const part of chunks(dedupe(ok, (r) => r.product_code))) {
        const res = await tx`
          insert into stock_product ${tx(part)}
          on conflict (product_code) do update set
            product_name = excluded.product_name,
            unit = excluded.unit,
            product_type = excluded.product_type,
            updated_at = now()`;
        result.written += res.count;
      }
    } else if (kind === "gl") {
      const { ok, rejected } = split(p.rows, mapGl, offset);
      result.rejected = rejected;
      for (const part of chunks(dedupe(ok, (r) => r.gl_code))) {
        const res = await tx`
          insert into stock_gl_account ${tx(part)}
          on conflict (gl_code) do update set gl_name = excluded.gl_name, updated_at = now()`;
        result.written += res.count;
      }
    } else if (kind === "classification") {
      const { ok, rejected } = split(p.rows, mapClassification, offset);
      result.rejected = rejected;
      let unknown = 0;
      // Blank cells keep what is already saved, so a partly filled sheet never wipes earlier work.
      for (const part of chunks(dedupe(ok, (r) => r.product_code))) {
        const res = await tx`
          update stock_product p set
            group_name       = coalesce(v.group_name, p.group_name),
            sub_group        = coalesce(v.sub_group, p.sub_group),
            lead_time_months = coalesce(v.lead_time_months::numeric, p.lead_time_months),
            safety_months    = coalesce(v.safety_months::numeric, p.safety_months),
            cover_months     = coalesce(v.cover_months::numeric, p.cover_months),
            moq              = coalesce(v.moq::numeric, p.moq),
            updated_at       = now()
          from (values ${tx(part.map((r) => [r.product_code, r.group_name, r.sub_group, r.lead_time_months, r.safety_months, r.cover_months, r.moq]) as unknown as string[][])})
            as v (product_code, group_name, sub_group, lead_time_months, safety_months, cover_months, moq)
          where p.product_code = v.product_code`;
        result.written += res.count;
        unknown += part.length - res.count;
      }
      result.unknown_products = unknown;
    }

    await tx`
      update stock_import_batch set
        row_count = row_count + ${result.written},
        status = ${batch >= total ? "done" : "running"}
      where id = ${batchId}`;
  });

  return result;
}

export class ImportError extends Error {}
