"use client";

// Trend lines and the cheque chart on the dashboard.
import { useEffect, useState } from "react";
import { fetchSent, fetchTrends, type TrendDay } from "@/lib/dpr/data";
import { short } from "@/lib/portal/format";
import { addDays, BS_MONTHS, fmtADShort, toBS } from "@/lib/tasks/rules";
import { Card, type Spark } from "./dash";

/** Empty until the database has dpr_trends(), so the cards simply show no line. */
export function useTrends(enabled: boolean) {
  const [days, setDays] = useState<TrendDay[]>([]);
  useEffect(() => { if (enabled) fetchTrends().then(setDays).catch(() => setDays([])); }, [enabled]);
  return days;
}

export function spark(days: TrendDay[], key: "total" | "over90" | "overdue", money = true): Spark | undefined {
  return line(days.filter((d) => d[key] !== null).map((d) => ({ date: d.date, value: Number(d[key]) })), money);
}

/** A trend line needs at least two days. */
export function line(points: Spark["points"], money = true): Spark | undefined {
  if (points.length < 2) return undefined;
  const first = points[0], change = points[points.length - 1].value - first.value;
  const size = money ? `Rs ${short(Math.abs(change))}` : String(Math.abs(change));
  return { points, text: `${change > 0 ? "Up " + size : change < 0 ? "Down " + size : "No change"} since ${fmtADShort(first.date, false)}` };
}

type SentRow = { sent_date: string; amount: number };

/** Amounts of cheques marked as sent, by Nepali month. Only people who may see the sent list get it.
 *  `load` must be the same function on every render. */
export function ChequesByMonth({ today, load = fetchSent }: { today: string; load?: (from: string, to: string) => Promise<SentRow[]> }) {
  const [rows, setRows] = useState<SentRow[] | null>(null);
  useEffect(() => { load(addDays(today, -399), today).then(setRows).catch(() => setRows(null)); }, [today, load]);
  if (!rows?.length) return null;

  const months = new Map<number, { label: string; total: number; count: number }>();
  for (const r of [...rows].sort((a, b) => a.sent_date.localeCompare(b.sent_date))) {
    const b = toBS(r.sent_date), k = b.y * 12 + b.m;
    const m = months.get(k) ?? { label: BS_MONTHS[b.m - 1], total: 0, count: 0 };
    m.total += Number(r.amount);
    m.count += 1;
    months.set(k, m);
  }
  const list = [...months.values()].slice(-12);
  const max = Math.max(...list.map((m) => m.total), 1);
  const first = rows.reduce((a, r) => (r.sent_date < a ? r.sent_date : a), rows[0].sent_date);
  const thisMonth = BS_MONTHS[toBS(today).m - 1];

  return (
    <Card title="Cheques sent to bank, by Nepali month" wide>
      <ul className="d-cols">
        {list.map((m, i) => (
          <li key={i} title={`${m.label}: Rs ${short(m.total)}, ${m.count} cheques`}>
            <b>Rs {short(m.total)}</b>
            <i style={{ height: `${Math.max(2, (m.total / max) * 110)}px` }} />
            <span>{m.label}{i === list.length - 1 && m.label === thisMonth ? " so far" : ""}</span>
          </li>
        ))}
      </ul>
      <p className="d-note">Cheques only, not cash or bank transfers. Records start {fmtADShort(first)}.</p>
    </Card>
  );
}
