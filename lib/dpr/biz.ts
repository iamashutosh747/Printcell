// DPR - Biz Print: how bills (CVOS) and due cheques turn into the Digital and Paper customer lists and their colours.
// Pure functions, so the rules can be tested without the database.
import type { Status } from "./rules";

export type BizBill = { v_no: string; v_date: string; gl_code: string; customer_name: string | null; cls_code: number | null; amount: number };
export type BizPdc = { v_number: string; gl_code: string; customer_name: string | null; cls_code: number | null; amount: number; cheque_no: string | null; cheque_date: string };
export type BizReport = {
  bills_synced_at: string | null; cheques_synced_at: string | null;
  bills: BizBill[]; pdcs: BizPdc[]; credit_days: Record<string, number>;
  bill_limits?: Record<string, number>; // Digital: overdue Click bills allowed. Absent until the database has them.
};
export type Book = "digital" | "paper";
export type BizClass = "Click" | "Machine" | "AMC" | "Others" | "A4" | "Art Board";
export const BOOK_CLASSES: Record<Book, BizClass[]> = { digital: ["Click", "Machine", "AMC", "Others"], paper: ["A4", "Art Board"] };
const CLASS_BY_CODE: Record<number, BizClass> = { 8: "Click", 9: "AMC", 10: "Machine", 12: "A4", 13: "Art Board" };
export const bizClass = (code: number | null): BizClass => (code != null && CLASS_BY_CODE[code]) || "Others";

export const DIGITAL_DAYS = 7; // a Click bill is overdue after this
export const DIGITAL_MAX_OVERDUE = 2; // overdue Click bills allowed, unless set for the customer
/** Their bills and cheques count in dues and PDCs, never as overdue. */
export const NEVER_OVERDUE: BizClass[] = ["Machine", "AMC"];
export const DEFAULT_CREDIT_DAYS = 30;

export type OpenBill = { v_no: string; v_date: string; age: number; open: number; overdue: boolean };
export type Pdc = BizPdc & { late: number; overdue: boolean };
export type ClassRow = {
  name: BizClass; dues: number; pdc: number; net: number;
  overdueBills: number; overdueValue: number; overduePdcs: number; overduePdcValue: number;
  bills: OpenBill[]; pdcs: Pdc[];
};
export type BizCustomer = {
  gl_code: string; name: string; status: Status; why: string; creditDays: number | null; maxBills: number | null; lbp: number | null;
  dues: number; pdc: number; net: number; overdueValue: number; overdueBills: number; overduePdcs: number; classes: ClassRow[];
};

const days = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);
const cents = (n: number) => Math.round(n * 100) / 100;
const total = <T,>(list: T[], f: (x: T) => number) => cents(list.reduce((s, x) => s + f(x), 0));
const distinct = (list: string[]) => new Set(list).size;

/** Credits pay off the oldest bills of the same class first. What is left over stays in the dues as an advance. */
export function openBills(bills: BizBill[], today: string, limit: number): OpenBill[] {
  let credit = -bills.reduce((s, b) => s + Math.min(0, Number(b.amount)), 0);
  const out: OpenBill[] = [];
  for (const b of bills.filter((x) => Number(x.amount) > 0).sort((a, c) => a.v_date.localeCompare(c.v_date) || a.v_no.localeCompare(c.v_no))) {
    const used = Math.min(credit, Number(b.amount));
    credit -= used;
    const open = cents(Number(b.amount) - used);
    if (open <= 0) continue;
    const age = days(b.v_date, today);
    out.push({ v_no: b.v_no, v_date: b.v_date, age, open, overdue: age > limit });
  }
  return out;
}

function classRow(name: BizClass, bills: BizBill[], pdcs: BizPdc[], today: string, limit: number): ClassRow {
  const counts = !NEVER_OVERDUE.includes(name);
  const open = openBills(bills, today, counts ? limit : Infinity);
  const cheques = pdcs.map((p) => { const late = days(p.cheque_date, today); return { ...p, late, overdue: counts && late > 0 }; }).sort((a, b) => a.cheque_date.localeCompare(b.cheque_date));
  const over = open.filter((b) => b.overdue), late = cheques.filter((p) => p.overdue);
  const dues = total(bills, (b) => Number(b.amount)), pdc = total(pdcs, (p) => Number(p.amount));
  return {
    name, dues, pdc, net: cents(dues - pdc), bills: open, pdcs: cheques,
    overdueBills: distinct(over.map((b) => b.v_no)), overdueValue: total(over, (b) => b.open),
    overduePdcs: distinct(late.map((p) => p.v_number)), overduePdcValue: total(late, (p) => Number(p.amount)),
  };
}

const rs = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });
const count = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;

/** First match wins. Others is never part of a colour. */
export function digitalStatus(classes: ClassRow[], maxBills = DIGITAL_MAX_OVERDUE): { status: Status; why: string } {
  const click = classes.find((c) => c.name === "Click");
  const pdc = click?.pdc ?? 0, over = click?.overdueValue ?? 0, n = click?.overdueBills ?? 0;
  const late = distinct(classes.filter((c) => c.name !== "Others").flatMap((c) => c.pdcs.filter((p) => p.overdue).map((p) => p.v_number)));
  if (pdc < over && late > 3) return { status: "Black", why: `${count(late, "PDC")} overdue, and Click PDCs of Rs ${rs.format(pdc)} do not cover Rs ${rs.format(over)} of overdue Click bills.` };
  if (late >= 1) return { status: "Gray", why: `${count(late, "PDC")} overdue.` };
  if (pdc > over) return { status: "Green", why: "Click PDCs are more than the overdue Click bills." };
  const past = n - maxBills; // each bill past the customer's limit is one step worse
  const status: Status = past <= 0 ? "Green" : past === 1 ? "Yellow" : past === 2 ? "Red" : past === 3 ? "Blue" : "Black";
  return { status, why: `${count(n, "overdue Click bill")} (${maxBills} allowed).` };
}

export function paperStatus(classes: ClassRow[], lbp: number | null, creditDays: number): { status: Status; why: string } {
  const pdc = total(classes, (c) => c.pdc), over = total(classes, (c) => c.overdueValue);
  const late = distinct(classes.flatMap((c) => c.pdcs.filter((p) => p.overdue).map((p) => p.v_number)));
  const age = lbp ?? 0, credit = `credit ${creditDays} days`;
  if (late === 0 && pdc >= over) return { status: "Green", why: over ? "PDCs cover the overdue bills." : "No overdue bills or PDCs." };
  if (age > creditDays + 60 && late >= 1) return { status: "Black", why: `Oldest bill is ${age} days (${credit}) and ${count(late, "PDC")} overdue.` };
  if (age > creditDays + 15) return { status: "Blue", why: `Oldest bill is ${age} days (${credit}).` };
  if (late >= 1) return { status: "Gray", why: `${count(late, "PDC")} overdue.` };
  if (age > creditDays) return { status: "Red", why: `Oldest bill is ${age} days (${credit}).` };
  return { status: "Green", why: `Within ${credit}.` };
}

export function bizCustomers(r: Pick<BizReport, "bills" | "pdcs" | "credit_days" | "bill_limits">, book: Book, today: string): BizCustomer[] {
  const wanted = BOOK_CLASSES[book];
  const by = new Map<string, { name: string; bills: BizBill[]; pdcs: BizPdc[] }>();
  const of = (x: { gl_code: string; customer_name: string | null; cls_code: number | null }) => {
    if (!wanted.includes(bizClass(x.cls_code))) return null;
    let c = by.get(x.gl_code);
    if (!c) by.set(x.gl_code, (c = { name: x.customer_name || `GL ${x.gl_code}`, bills: [], pdcs: [] }));
    return c;
  };
  for (const b of r.bills) of(b)?.bills.push(b);
  for (const p of r.pdcs) of(p)?.pdcs.push(p);

  return [...by].map(([gl_code, c]) => {
    const creditDays = book === "paper" ? r.credit_days[gl_code] ?? DEFAULT_CREDIT_DAYS : null;
    const limit = creditDays ?? DIGITAL_DAYS;
    const maxBills = book === "digital" ? r.bill_limits?.[gl_code] ?? DIGITAL_MAX_OVERDUE : null;
    const classes = wanted.map((name) => classRow(name, c.bills.filter((b) => bizClass(b.cls_code) === name), c.pdcs.filter((p) => bizClass(p.cls_code) === name), today, limit))
      .filter((row, i) => c.bills.some((b) => bizClass(b.cls_code) === wanted[i]) || row.pdcs.length);
    const ages = classes.flatMap((x) => x.bills.map((b) => b.age));
    const lbp = ages.length ? Math.max(...ages) : null;
    return {
      gl_code, name: c.name, creditDays, maxBills, lbp, classes,
      dues: total(classes, (x) => x.dues), pdc: total(classes, (x) => x.pdc), net: total(classes, (x) => x.net),
      overdueValue: total(classes, (x) => x.overdueValue), overdueBills: classes.reduce((s, x) => s + x.overdueBills, 0),
      overduePdcs: distinct(classes.flatMap((x) => x.pdcs.filter((p) => p.overdue).map((p) => p.v_number))),
      ...(book === "digital" ? digitalStatus(classes, maxBills!) : paperStatus(classes, lbp, creditDays!)),
    };
  });
}
