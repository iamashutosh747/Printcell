// PDF and Excel files. The libraries are loaded only when someone exports.
import type { jsPDF as JsPdf } from "jspdf";
import type { CellInput, RowInput, Styles } from "jspdf-autotable";
import type { ExportRow } from "./data";
import { BOOK_CLASSES, type BizCustomer, type Book } from "./biz";
import { COMPANY, companyText, type CompanyFilter,
  STATUSES, fmtDate, money, plural, slugify, sum, chequeWhen,
  type Bill, type Cheque, type Customer, type SentCheque, type Status,
} from "./rules";

type RGB = [number, number, number];
const STATUS_FILL: Record<Status, { fill: RGB; text: RGB }> = {
  Black: { fill: [63, 67, 75], text: [255, 255, 255] }, Gray: { fill: [240, 240, 241], text: [88, 91, 96] },
  Blue: { fill: [220, 234, 242], text: [38, 80, 109] }, Red: { fill: [246, 225, 227], text: [117, 50, 58] },
  Yellow: { fill: [250, 243, 223], text: [129, 107, 39] }, Green: { fill: [223, 238, 232], text: [45, 92, 76] },
};
const INK: RGB = [29, 32, 36], MUTED: RGB = [85, 90, 98], LINE: RGB = [226, 228, 223];
const HEAD: Partial<Styles> = { fillColor: [36, 39, 43], textColor: [255, 255, 255], fontStyle: "bold" };
const FOOT: Partial<Styles> = { fillColor: [245, 246, 243], textColor: INK, fontStyle: "bold" };

async function pdfLibs() {
  const [{ jsPDF }, { default: autoTable }] = await Promise.all([import("jspdf"), import("jspdf-autotable")]);
  return { jsPDF, autoTable };
}
const endY = (doc: JsPdf) => (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY;

function text(doc: JsPdf, value: string, x: number, y: number, size: number, bold = false, color: RGB = bold ? INK : MUTED) {
  doc.setFont("helvetica", bold ? "bold" : "normal");
  doc.setFontSize(size);
  doc.setTextColor(...color);
  doc.text(value, x, y);
}
function pageNumbers(doc: JsPdf) {
  const n = doc.getNumberOfPages(), W = doc.internal.pageSize.getWidth(), H = doc.internal.pageSize.getHeight();
  for (let i = 1; i <= n; i++) {
    doc.setPage(i);
    doc.setFont("helvetica", "normal"); doc.setFontSize(8); doc.setTextColor(120);
    doc.text(`Page ${i} of ${n}`, W - 40, H - 20, { align: "right" });
  }
}

type FitOptions = { fs: number; minFs: number; pad: number; margin: number; baseW: number; boldCols?: number[] };
/** Page width and font size so no table cell wraps: shrink the font a little, then widen the page. */
function noWrapFit(m: JsPdf, head: string[], body: string[][], foot: string[], o: FitOptions) {
  const bold = o.boldCols ?? [];
  const need = (fs: number) => {
    let w = 2 * o.margin + 2;
    for (let c = 0; c < head.length; c++) {
      let widest = 0;
      const eat = (rows: string[][], allBold: boolean) => rows.forEach((r) => {
        m.setFont("helvetica", allBold || bold.includes(c) ? "bold" : "normal");
        m.setFontSize(fs);
        widest = Math.max(widest, m.getTextWidth(r[c] ?? ""));
      });
      eat([head], true); eat(body, false); eat([foot], true);
      w += widest + 2 * o.pad + 1;
    }
    return Math.ceil(w);
  };
  for (let fs = o.fs; fs >= o.minFs; fs -= 0.5) if (need(fs) <= o.baseW) return { fs, w: o.baseW };
  return { fs: o.minFs, w: Math.max(o.baseW, need(o.minFs)) };
}

/** Cheques to send, as filtered on screen. */
export async function chequesPdf(rows: Cheque[], o: { company: CompanyFilter; today: string; agent: string; agentText: string; when: string; sent: "all" | "unsent" | "sent"; q: string }) {
  const { jsPDF, autoTable } = await pdfLibs();
  const showSent = o.sent === "all";
  const both = o.company === "all";
  const cls = o.company !== "pc";
  const head = ["Customer", ...(both ? ["Company"] : []), ...(cls ? ["Class"] : []), "Cheque no.", "Cheque date", "Age", "Status", ...(showSent ? ["Sent"] : []), "Amount"];
  const body = rows.map((p) => [p.customer_name || "", ...(both ? [COMPANY[p.company ?? "pc"]] : []), ...(cls ? [p.class_name || ""] : []), p.cheque_no || p.v_number || "", fmtDate(p.cheque_date, true), String(p.age),
    chequeWhen(p) ?? "", ...(showSent ? [p.sent ? "Yes" : ""] : []), money(p.amount)]);
  const last = head.length - 1;
  const foot = [`Total (${rows.length})`, ...Array<string>(last - 1).fill(""), money(sum(rows))];
  const fit = noWrapFit(new jsPDF({ unit: "pt" }), head, body, foot, { fs: 9, minFs: 7.5, pad: 4, margin: 40, baseW: 595 });
  const doc = new jsPDF({ unit: "pt", format: [fit.w, 842] });
  text(doc, `Cheques to send: ${companyText(o.company)}`, 40, 46, 16, true);
  text(doc, `Date: ${fmtDate(o.today)}     Agent: ${o.agentText}`, 40, 64, 9.5);
  text(doc, `Cheque date: ${o.when === "all" ? "Overdue, today and tomorrow" : o.when}     Sent today: ${{ all: "All", unsent: "Not sent yet", sent: "Sent" }[o.sent]}` +
    (o.q.trim() ? `     Search: ${o.q.trim()}` : ""), 40, 78, 9.5);
  autoTable(doc, { startY: 92, head: [head], body, foot: [foot], showFoot: "lastPage", theme: "grid", margin: { left: 40, right: 40 },
    styles: { fontSize: fit.fs, cellPadding: 4, textColor: INK, lineColor: LINE, overflow: "visible" }, headStyles: HEAD, footStyles: FOOT,
    columnStyles: { [head.indexOf("Age")]: { halign: "right" }, [last]: { halign: "right" } } });
  pageNumbers(doc);
  doc.save(`pdc-${o.company}-${o.today}${o.agent && o.agent !== "__none" ? "-" + slugify(o.agent) : ""}.pdf`);
}

export async function sentExcel(rows: SentCheque[], from: string, to: string, company: CompanyFilter) {
  const XLSX = await import("xlsx");
  const both = company === "all";
  const cls = company !== "pc";
  const co = (r: SentCheque) => [...(both ? [COMPANY[r.company ?? "pc"]] : []), ...(cls ? [r.class_name || ""] : [])];
  const aoa: (string | number)[][] = [["Sent on", ...(both ? ["Company"] : []), ...(cls ? ["Class"] : []), "Customer name", "Cheque no.", "Cheque date", "Amount"]];
  rows.forEach((r) => aoa.push([fmtDate(r.sent_date, true), ...co(r), r.customer_name || "", r.cheque_no || r.v_number || "", fmtDate(r.cheque_date, true), Number(r.amount || 0)]));
  aoa.push(["", ...(both ? [""] : []), ...(cls ? [""] : []), `Total (${rows.length})`, "", "", sum(rows)]);
  const ws = XLSX.utils.aoa_to_sheet(aoa);
  ws["!cols"] = [{ wch: 14 }, ...(both ? [{ wch: 14 }] : []), ...(cls ? [{ wch: 16 }] : []), { wch: 38 }, { wch: 16 }, { wch: 14 }, { wch: 16 }];
  const amount = "ABCDEFG"[aoa[0].length - 1];
  for (let i = 1; i < aoa.length; i++) { const c = ws[amount + (i + 1)]; if (c) { c.t = "n"; c.z = "#,##0.00"; } }
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Sent cheques");
  XLSX.writeFile(wb, `sent-cheques-${company}-${from === to ? from : from + "_to_" + to}.xlsx`);
}

/** DPR - Biz Print: one row per customer, with the figures for each class. */
export async function bizExcel(rows: BizCustomer[], book: Book, today: string) {
  const XLSX = await import("xlsx");
  const classes = BOOK_CLASSES[book];
  const parts = ["Dues", "PDCs", "Net", "Overdue bills", "Overdue bill value", "Overdue PDCs", "Overdue PDC value"];
  const head = ["Customer name", "GL code", "Status", book === "paper" ? "Credit Days" : "Click bills allowed", "LBP", "Total dues", "Total PDCs", "Net",
    ...classes.flatMap((c) => parts.map((p) => `${c} ${p}`))];
  const aoa: (string | number)[][] = [head, ...rows.map((r) => [r.name, r.gl_code, r.status, (book === "paper" ? r.creditDays : r.maxBills) ?? "", r.lbp ?? "", r.dues, r.pdc, r.net,
    ...classes.flatMap((name) => {
      const c = r.classes.find((x) => x.name === name);
      return c ? [c.dues, c.pdc, c.net, c.overdueBills, c.overdueValue, c.overduePdcs, c.overduePdcValue] : parts.map(() => 0);
    })])];
  const ws = XLSX.utils.aoa_to_sheet(aoa);
  ws["!cols"] = head.map((h, i) => ({ wch: i === 0 ? 38 : Math.max(12, h.length + 2) }));
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, book === "digital" ? "Digital" : "Paper");
  XLSX.writeFile(wb, `biz-print-${book}-${today}.xlsx`);
}

/** One customer's bills and cheques (no status shown). */
export async function customerPdf(c: Customer, bills: Bill[], pdcs: Cheque[], today: string) {
  const { jsPDF, autoTable } = await pdfLibs();
  const doc = new jsPDF({ unit: "pt", format: "a4" });
  const L = 40, R = doc.internal.pageSize.getWidth() - 40;
  const name = String(c.customer_name || "");
  doc.setFont("helvetica", "bold"); doc.setFontSize(17); doc.setTextColor(...INK);
  doc.text(name, L, 50, { maxWidth: R - L });
  let y = 50 + (doc.splitTextToSize(name, R - L).length - 1) * 20 + 18;
  text(doc, `GL ${c.gl_code}     Report date: ${fmtDate(today)}`, L, y, 10);
  y += 14;
  const dash = (v: unknown) => (v === null || v === undefined || v === "" ? "–" : String(v));
  const styles: Partial<Styles> = { fontSize: 9.5, cellPadding: 5, textColor: INK, lineColor: LINE, lineWidth: 0.5 };
  const pairs = [["Total dues", money(c.total_due)], ["Total PDC", money(c.total_pdc)], ["LBS (days since last bill)", dash(c.lbs)], ["LBP (days since oldest bill)", dash(c.lbp)],
    ["Credit days", dash(c.credit_days)], ["Bills past credit days", money(c.over_credit)], ["Bills past credit + 30 days", money(c.over_credit_30)],
    ["Cheques past due date", String(c.overdue_pdc_count || 0)], ["Overdue cheques total", money(sum(pdcs.filter((p) => p.age != null && p.age > 0)))], ["Payment type", dash(c.payment_term)]];
  const grid: string[][] = [];
  for (let i = 0; i < pairs.length; i += 2) grid.push([...pairs[i], ...pairs[i + 1]]);
  const label: Partial<Styles> = { fontStyle: "bold", fillColor: [245, 246, 243], cellWidth: 150 };
  autoTable(doc, { startY: y, body: grid, theme: "grid", margin: { left: L, right: 40 }, styles,
    columnStyles: { 0: label, 1: { halign: "right", cellWidth: 105 }, 2: label, 3: { halign: "right", cellWidth: 110 } } });
  y = endY(doc) + 24;

  const section = (title: string, count: string) => {
    if (y > doc.internal.pageSize.getHeight() - 120) { doc.addPage(); y = 50; }
    text(doc, title, L, y, 12, true);
    doc.setFont("helvetica", "normal"); doc.setFontSize(9.5); doc.setTextColor(...MUTED);
    doc.text(count, R, y, { align: "right" });
    y += 8;
  };
  const right = (content: string): CellInput => ({ content, styles: { halign: "right" } });
  const table = (head: CellInput[], body: RowInput[], total: number) => {
    autoTable(doc, { startY: y, theme: "grid", margin: { left: L, right: 40 }, styles, headStyles: HEAD, footStyles: FOOT, showFoot: "lastPage",
      head: [head], body, foot: [["Total", "", "", right(money(total))]], columnStyles: { 2: { halign: "right" }, 3: { halign: "right" } } });
    y = endY(doc) + 24;
  };
  section("Bills", plural(bills.length, "bill"));
  if (!bills.length) { text(doc, "No open bills.", L, y + 14, 10); y += 34; }
  else table(["Bill no.", "Date", right("Age (days)"), right("Amount")], bills.map((b) => [b.v_no || "–", fmtDate(b.v_date), dash(b.age), money(b.amount)]), sum(bills));
  section("PDC cheques", plural(pdcs.length, "cheque"));
  const age = (p: Cheque) => (p.age == null ? "–" : p.age > 0 ? String(p.age) : p.age === 0 ? "today" : `in ${-p.age}d`);
  if (!pdcs.length) text(doc, "No PDC due.", L, y + 14, 10);
  else table(["Cheque no.", "Cheque date", right("Age (days)"), right("Amount")], pdcs.map((p) => [p.cheque_no || p.v_number || "–", fmtDate(p.cheque_date), age(p), money(p.amount)]), sum(pdcs));
  pageNumbers(doc);
  doc.save(`${slugify(name || "customer")}-${today}.pdf`);
}

// ---------- the customer list ----------
export type Item = { c: Customer; r: ExportRow };
type Col = { k: string; label: string; on?: boolean; num?: boolean; plain?: boolean; get: (x: Item, pdcs: Cheque[]) => string | number | null };
const n = (v: number | null) => (v == null ? null : Number(v));
export const COLS: Col[] = [
  { k: "gl", label: "GL code", get: ({ c }) => String(c.gl_code) },
  { k: "agent", label: "Agent name", on: true, get: ({ c, r }) => r.agent_name || c.agent_name || "–" },
  { k: "status", label: "Status", on: true, get: ({ c }) => c.status || "" },
  { k: "term", label: "Payment type", on: true, get: ({ c, r }) => r.payment_term || c.payment_term || "–" },
  { k: "due", on: true, label: "Total dues", num: true, get: ({ c }) => Number(c.total_due || 0) },
  { k: "pdc", on: true, label: "Total PDC", num: true, get: ({ c }) => Number(c.total_pdc || 0) },
  { k: "netamt", on: true, label: "Net amount (dues − PDC)", num: true, get: ({ c }) => Number(c.total_due || 0) - Number(c.total_pdc || 0) },
  { k: "credit", label: "Credit days", num: true, plain: true, get: ({ c }) => n(c.credit_days) },
  { k: "over", label: "Bills past credit", num: true, get: ({ c }) => Number(c.over_credit || 0) },
  { k: "over30", label: "Past credit + 30", num: true, get: ({ c }) => Number(c.over_credit_30 || 0) },
  { k: "net", label: "Past credit, not covered by PDC", num: true, get: ({ c }) => Number(c.net_over_credit || 0) },
  { k: "net30", label: "Past credit + 30, not covered by PDC", num: true, get: ({ c }) => Number(c.net_over_credit_30 || 0) },
  { k: "lbp", on: true, label: "Oldest bill (LBP) days", num: true, plain: true, get: ({ c }) => n(c.lbp) },
  { k: "pdcage", label: "PDC aging (oldest PDC) days", num: true, plain: true, get: (_, pdcs) => { const a = pdcs.map((p) => p.age).filter((x) => x != null).map(Number); return a.length ? Math.max(...a) : null; } },
  { k: "lbs", on: true, label: "Last bill (LBS) days ago", num: true, plain: true, get: ({ c }) => n(c.lbs) },
  { k: "late", label: "Cheques past date", num: true, plain: true, get: ({ c }) => Number(c.overdue_pdc_count || 0) },
  { k: "lateamt", on: true, label: "Overdue cheques total", num: true, get: (_, pdcs) => sum(pdcs.filter((p) => p.age != null && p.age > 0)) },
  { k: "reminder", label: "Reminder", num: true, plain: true, get: ({ r }) => n(r.reminder_days ?? null) },
];
const PDC_LABELS: Record<string, string> = { due: "Total current dues", pdc: "Total PDCs", netamt: "Net amount remaining" };

export type ListOptions = {
  kind: "pdf" | "xlsx"; keys: string[]; statuses: Status[]; pdcView: boolean; pdcsBy: Map<string, Cheque[]>;
  reportDate: string | null; today: string; agentText: string; q: string; sortText: string;
};
export async function customerList(picked: Item[], o: ListOptions) {
  const cols = COLS.filter((c) => o.keys.includes(c.k)).map((c) => (o.pdcView && PDC_LABELS[c.k] ? { ...c, label: PDC_LABELS[c.k] } : c));
  const get = (col: Col, x: Item) => col.get(x, o.pdcsBy.get(String(x.c.gl_code)) ?? []);
  const name = (x: Item) => x.r.customer_name || x.c.customer_name || "";
  const agent = (x: Item) => x.r.agent_name || x.c.agent_name || "";
  const byName = (a: string, b: string) => a.localeCompare(b, undefined, { sensitivity: "base" });
  const items = o.pdcView
    ? [...picked].sort((a, b) => byName(agent(a) || "~", agent(b) || "~") || byName(name(a), name(b)))
    : picked;
  const group = (x: Item) => agent(x) || "No agent";
  const totals = cols.map((col) => (col.num && !col.plain ? sum(items, (x) => get(col, x)) : null));
  const allStatuses = o.statuses.length === STATUSES.length;
  const stem = "customers-" + (o.pdcView ? "pdc-" : "") + (allStatuses ? "all" : o.statuses.map((s) => s.toLowerCase()).join("-")) +
    (o.agentText ? "-" + slugify(o.agentText) : "") + (o.q ? "-" + slugify(o.q) : "") + "-" + o.today;
  const head = ["Customer name", ...cols.map((c) => c.label)];
  const totalLabel = `Total customers: ${items.length}`;

  if (o.kind === "xlsx") {
    const XLSX = await import("xlsx");
    const aoa: (string | number)[][] = [head];
    let last: string | null = null;
    items.forEach((x) => {
      if (o.pdcView && group(x) !== last) { last = group(x); aoa.push([last]); }
      aoa.push([name(x), ...cols.map((c) => get(c, x) ?? "")]);
    });
    aoa.push([totalLabel, ...totals.map((t) => t ?? "")]);
    const ws = XLSX.utils.aoa_to_sheet(aoa);
    ws["!cols"] = [{ wch: 38 }, ...cols.map((c) => ({ wch: c.num ? 18 : c.k === "agent" ? 22 : 12 }))];
    cols.forEach((c, ci) => {
      if (c.num && !c.plain) for (let i = 1; i < aoa.length; i++) {
        const cell = ws[XLSX.utils.encode_cell({ r: i, c: ci + 1 })];
        if (cell && cell.t === "n") cell.z = "#,##0.00";
      }
    });
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Customers");
    XLSX.writeFile(wb, stem + ".xlsx");
    return;
  }

  const { jsPDF, autoTable } = await pdfLibs();
  const wide = cols.length > 3;
  const shown = (col: Col, v: string | number | null) => (v == null ? "–" : col.num ? (col.plain ? String(v) : money(v)) : String(v));
  const rows = items.map((x) => [name(x), ...cols.map((c) => shown(c, get(c, x)))]);
  const foot = [totalLabel, ...totals.map((t) => (t == null ? "" : money(t)))];
  const fit = noWrapFit(new jsPDF({ unit: "pt" }), head, rows, foot, { fs: cols.length > 8 ? 7.5 : 9.5, minFs: 6.5, pad: 5, margin: 40,
    baseW: wide ? 842 : 595, boldCols: cols.map((c, i) => (c.k === "status" ? i + 1 : -1)).filter((i) => i > 0) });
  const doc = new jsPDF({ unit: "pt", format: wide ? [fit.w, 595] : [fit.w, 842], orientation: wide ? "landscape" : "portrait" });
  text(doc, "Customer list", 40, 40, 16, true);
  text(doc, `Data of ${fmtDate(o.reportDate)}` + (o.pdcView ? "" : `     Statuses: ${allStatuses ? "All" : o.statuses.join(", ")}`) +
    (o.agentText ? `     Agent: ${o.agentText}` : "") + (o.q ? `     Search: ${o.q}` : "") + `     Sort: ${o.sortText}`, 40, 56, 9.5);
  if (!o.pdcView) text(doc, STATUSES.filter((s) => o.statuses.includes(s)).map((s) => `${s} ${items.filter((x) => x.c.status === s).length}`).join("   ·   "), 40, 70, 9.5);
  const statusCol = cols.findIndex((c) => c.k === "status") + 1;
  const columnStyles: Record<number, Partial<Styles>> = {};
  cols.forEach((c, i) => { if (c.num) columnStyles[i + 1] = { halign: "right" }; else if (c.k === "status") columnStyles[i + 1] = { halign: "center", fontStyle: "bold" }; });
  const body: RowInput[] = [];
  let last: string | null = null;
  items.forEach((x, i) => {
    if (o.pdcView && group(x) !== last) {
      last = group(x);
      body.push([{ content: last, colSpan: cols.length + 1, styles: { fillColor: [236, 238, 233], fontStyle: "bold", halign: "left" } }]);
    }
    body.push(rows[i]);
  });
  autoTable(doc, { startY: 82, head: [head], body, foot: [foot], showFoot: "lastPage", theme: "grid", margin: { left: 40, right: 40, bottom: 34 },
    styles: { fontSize: fit.fs, cellPadding: 5, textColor: INK, lineColor: LINE, lineWidth: 0.5, overflow: "visible" }, headStyles: HEAD, footStyles: FOOT, columnStyles,
    didParseCell: (h) => {
      if (statusCol && h.section === "body" && h.column.index === statusCol) {
        const c = STATUS_FILL[h.cell.raw as Status];
        if (c) { h.cell.styles.fillColor = c.fill; h.cell.styles.textColor = c.text; }
      }
    } });
  pageNumbers(doc);
  doc.save(stem + ".pdf");
}
