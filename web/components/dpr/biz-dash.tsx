"use client";

// The dashboard above the Digital and Paper customer lists.
import { useMemo } from "react";
import { bizCustomers, BOOK_CLASSES, DIGITAL_MAX_OVERDUE, type BizReport, type Book } from "@/lib/dpr/biz";
import { fetchBizSent, type BizTrendDay } from "@/lib/dpr/data";
import { sum } from "@/lib/dpr/rules";
import { short } from "@/lib/portal/format";
import { Card, HBars, Kpis, type BarRow } from "../dash";
import { ChequesByMonth, line } from "../trends";

// A sent cheque's classes are all Paper (A4, Art Board) or all Digital.
const sentFor = (paper: boolean) => (from: string, to: string) =>
  fetchBizSent(from, to).then((rows) => rows.filter((r) => /A4|Art Board/.test(r.class_name ?? "") === paper));
const SENT = { digital: sentFor(false), paper: sentFor(true) };
const BANDS: Record<Book, number[]> = { digital: [7, 15, 30, 60], paper: [30, 45, 90] };

export function BizDashboard({ book, report, trends, today }: { book: Book; report: BizReport; trends: BizTrendDay[]; today: string }) {
  const customers = useMemo(() => bizCustomers(report, book, today), [report, book, today]);
  const spark = (key: Exclude<keyof BizTrendDay, "date">, money = true) => line(trends.map((d) => ({ date: d.date, value: Number(d[key]) })), money);

  const classes = customers.flatMap((c) => c.classes);
  const bills = classes.flatMap((x) => x.bills);
  const late = new Map(classes.flatMap((x) => x.pdcs.filter((p) => p.overdue).map((p) => [p.v_number, 0] as const)));
  const lateValue = sum(classes, (x) => x.overduePdcValue);
  const overLimit = customers.filter((c) => book === "paper"
    ? c.overdueValue > 0
    : (c.classes.find((x) => x.name === "Click")?.overdueBills ?? 0) > c.maxBills!).length;

  const edges = [...BANDS[book], Infinity];
  const ages: BarRow[] = edges.map((to, i) => {
    const from = i ? edges[i - 1] + 1 : 0;
    const value = sum(bills.filter((b) => b.age >= (i ? from : -Infinity) && b.age <= to), (b) => b.open);
    return { label: to === Infinity ? `Over ${from - 1} days` : `${from} to ${to} days`, value, text: `Rs ${short(value)}`, color: to === Infinity ? "var(--bad)" : undefined };
  });
  const byClass: BarRow[] = BOOK_CLASSES[book].map((name) => {
    const value = sum(classes.filter((x) => x.name === name), (x) => x.dues);
    return { label: name, value, text: `Rs ${short(value)}` };
  });

  return (
    <>
      <Kpis items={[
        { label: "Outstanding", value: `Rs ${short(sum(customers, (c) => c.dues))}`, note: `${customers.length} customers`, spark: spark("total") },
        { label: "Overdue bills", value: `Rs ${short(sum(customers, (c) => c.overdueValue))}`, note: book === "paper" ? "past Credit Days" : "past 7 days", tone: "bad", spark: spark("overdue") },
        { label: "Cheques overdue", value: late.size, note: `Rs ${short(lateValue)}`, tone: "bad", spark: spark("cheques", false) },
        { label: book === "paper" ? "Past Credit Days" : "Over bill limit", value: overLimit, note: book === "paper" ? "customers" : `customers (limit ${DIGITAL_MAX_OVERDUE} unless set)`, tone: "warn", spark: spark("over_limit", false) },
      ]} />
      <div className="d-cards">
        <Card title="Unpaid bills by age"><HBars rows={ages} empty="No open bills." /></Card>
        <Card title="Outstanding by class"><HBars rows={byClass} /></Card>
      </div>
      <div className="d-cards"><ChequesByMonth key={book} today={today} load={SENT[book]} /></div>
    </>
  );
}
