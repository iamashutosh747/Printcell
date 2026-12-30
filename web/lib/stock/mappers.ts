import { fiscalYearOf, parseMiti, toFiscalMonth } from "./bs";
import { asDate, asNumber, asText, pick, type RawRow } from "./values";

export type TxnRecord = {
  fiscal_year: string;
  source: string;
  v_no: string;
  s_no: number;
  direction: 1 | -1;
  v_date: string | null;
  bs_year: number;
  bs_month: number;
  bs_day: number;
  fiscal_month: number;
  product_code: string;
  gl_code: string | null;
  qty: number;
  rate: number | null;
  amount: number | null;
  ref_v_no: string | null;
};

export type MapResult<T> = { record: T } | { error: string };

/**
 * Maps one dbo.Stock_Transaction row. Direction comes from Transaction_type (I / O),
 * the BS date from V_Miti, and the quantity from StockQty (falling back to Quantity).
 * The opening balance (OB) is dated the last day of the previous year, so it gets fiscal month 0.
 */
export function mapTransaction(row: RawRow, fiscalYear: string): MapResult<TxnRecord> {
  const source = asText(pick(row, "source", "Source"))?.toUpperCase();
  const vNo = asText(pick(row, "V_No"));
  const product = asText(pick(row, "ProductCode", "Product_Code", "P_Code"));
  const type = asText(pick(row, "Transaction_type", "TransactionType"))?.toUpperCase();
  const miti = parseMiti(pick(row, "V_Miti"));
  const qty = asNumber(pick(row, "StockQty", "Quantity"));
  if (!source) return { error: "missing source" };
  if (!vNo) return { error: "missing V_No" };
  if (!product) return { error: "missing ProductCode" };
  if (type !== "I" && type !== "O") return { error: `Transaction_type must be I or O, got ${type ?? "blank"}` };
  if (!miti) return { error: "missing or bad V_Miti" };
  if (qty === null) return { error: "missing StockQty" };

  const isOpening = source === "OB";
  return {
    record: {
      fiscal_year: fiscalYear,
      source,
      v_no: vNo,
      s_no: asNumber(pick(row, "S_no", "SNo")) ?? 0,
      direction: type === "I" ? 1 : -1,
      v_date: asDate(pick(row, "V_Date")),
      bs_year: miti.year,
      bs_month: miti.month,
      bs_day: miti.day,
      fiscal_month: isOpening ? 0 : toFiscalMonth(miti.month),
      product_code: product,
      gl_code: asText(pick(row, "Gl_Code")),
      qty: Math.abs(qty),
      rate: asNumber(pick(row, "Rate")),
      amount: asNumber(pick(row, "Netamt", "Amount")),
      ref_v_no: asText(pick(row, "RefV_No")),
    },
  };
}

/** Fiscal year most rows fall in, ignoring the opening balance (dated the day before the year starts). */
export function detectFiscalYear(rows: RawRow[]): string | null {
  const counts = new Map<string, number>();
  for (const row of rows) {
    if (asText(pick(row, "source"))?.toUpperCase() === "OB") continue;
    const miti = parseMiti(pick(row, "V_Miti"));
    if (!miti) continue;
    const fy = fiscalYearOf(miti.year, miti.month);
    counts.set(fy, (counts.get(fy) ?? 0) + 1);
  }
  let best: string | null = null;
  for (const [fy, n] of counts) if (!best || n > counts.get(best)!) best = fy;
  return best;
}

export type ProductRecord = { product_code: string; product_name: string; unit: string | null; product_type: string | null };

export function mapProduct(row: RawRow): MapResult<ProductRecord> {
  const code = asText(pick(row, "P_Code", "Product Code", "ProductCode"));
  const name = asText(pick(row, "P_Desc", "Product Name", "ProductName"));
  if (!code) return { error: "missing P_Code" };
  if (!name) return { error: "missing P_Desc" };
  return {
    record: {
      product_code: code,
      product_name: name,
      unit: asText(pick(row, "Unit")),
      product_type: asText(pick(row, "P_Type")),
    },
  };
}

export type GlRecord = { gl_code: string; gl_name: string };

export function mapGl(row: RawRow): MapResult<GlRecord> {
  const code = asText(pick(row, "Gl_Code", "GL Code"));
  const name = asText(pick(row, "Gl_Desc", "GL Name", "Name"));
  if (!code) return { error: "missing Gl_Code" };
  if (!name) return { error: "missing Gl_Desc" };
  return { record: { gl_code: code, gl_name: name } };
}

export type ClassificationRecord = {
  product_code: string;
  group_name: string | null;
  sub_group: string | null;
  lead_time_months: number | null;
  safety_months: number | null;
  cover_months: number | null;
  moq: number | null;
};

/** Our own Group / Sub Group per product, plus optional reorder settings. */
export function mapClassification(row: RawRow): MapResult<ClassificationRecord> {
  const code = asText(pick(row, "Product Code", "P_Code", "ProductCode", "product_code"));
  if (!code) return { error: "missing Product Code" };
  return {
    record: {
      product_code: code,
      group_name: asText(pick(row, "Group", "group_name")),
      sub_group: asText(pick(row, "Sub Group", "SubGroup", "sub_group")),
      lead_time_months: asNumber(pick(row, "Lead Time (months)", "Lead Time", "lead_time_months")),
      safety_months: asNumber(pick(row, "Safety (months)", "Safety Months", "safety_months")),
      cover_months: asNumber(pick(row, "Cover (months)", "Cover Months", "cover_months")),
      moq: asNumber(pick(row, "MOQ", "moq")),
    },
  };
}
