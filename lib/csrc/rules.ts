// The CSRC business rules, free of React and the database so they can be tested.
import { fmtIso, parseIsoDate } from "./bs-calendar.ts";
import type { Customer, Machine, SchStatus } from "./types.ts";

export const PROBLEM_OPTIONS = ["CTP", "PROCESSOR", "KM", "KOMORI", "SOLIDBIND"];
/** Ticked on scheduled visits. Stored as newline-joined labels in services.troubleshooting. */
export const SCH_CHECKS = ["Clean chargers", "Clean filters", "Clear rollers", "Clean duplex unit",
  "Clean intermediate transfer cleaning unit", "Clean color registration unit", "Clean glass"];
export const MACHINE_BRANDS = ["Konica Minolta", "Kodak", "Komori", "Solidbind", "Other"];
export const MAX_CUSTOMERS_PER_DAY = 4;
const DAY = 86400000;

export const todayIso = () => fmtIso(new Date());
export function addDaysIso(iso: string, n: number) {
  const d = parseIsoDate(iso)!;
  d.setDate(d.getDate() + n);
  return fmtIso(d);
}
export const daysBetween = (from: string, to: string) =>
  Math.round((parseIsoDate(to)!.getTime() - parseIsoDate(from)!.getTime()) / DAY);

export function schStatus(nextDue: string | null, today: string): SchStatus {
  if (!nextDue) return "new";
  if (nextDue < today) return "overdue";
  return nextDue <= addDaysIso(today, 7) ? "due_soon" : "ok";
}

/** Sunday to Friday. Saturday is an off day and is never schedulable. */
export function weekDates(today: string, offset: number): Date[] {
  const t = parseIsoDate(today)!;
  const sunday = new Date(t);
  sunday.setDate(t.getDate() - t.getDay() + offset * 7);
  return Array.from({ length: 6 }, (_, i) => {
    const d = new Date(sunday);
    d.setDate(sunday.getDate() + i);
    return d;
  });
}

/** "date|engineer" to the set of customers that engineer has that day. */
export type DayLoads = Record<string, Set<number>>;

export function engineerAtLimit(loads: DayLoads, date: string, customerId: number, engineerId: number) {
  const set = loads[`${date}|${engineerId}`];
  return !!set && !set.has(customerId) && set.size >= MAX_CUSTOMERS_PER_DAY;
}

/** Scheduled visits due by today this fiscal year, counted from the install date or the year's start. */
export function expectedVisits(c: Pick<Customer, "machines" | "initial_last_visit" | "sch_interval_days">,
  from: string, to: string, today: string): number | null {
  const installs = c.machines.map((m) => m.install_date).filter(Boolean).sort() as string[];
  const anchor = installs[0] ?? c.initial_last_visit;
  if (!anchor) return null;
  const start = anchor > from ? anchor : from;
  const end = today < to ? today : to;
  if (end < start) return 0;
  return Math.max(0, Math.round((daysBetween(start, end) + 1) / (c.sch_interval_days || 21)));
}

/** Splits stored troubleshooting text into ticked checklist items and free-text lines. */
export function splitTroubleshooting(text: string | null) {
  const lines = text ? text.split("\n") : [];
  return { checked: lines.filter((l) => SCH_CHECKS.includes(l)), others: lines.filter((l) => !SCH_CHECKS.includes(l)) };
}

export const machineLabel = (m: Machine) => `${m.brand || ""} ${m.model}${m.serial_no ? " — " + m.serial_no : ""}`.trim();

export function shareMessage(f: {
  customer: string; date: string; type: "SCH" | "OC"; engineers: string; machine: string; problems: string[]; comment: string;
}) {
  return [
    "CSRC Service Visit Confirmation",
    "",
    `Customer: ${f.customer}`,
    `Date: ${f.date}`,
    `Type: ${f.type === "SCH" ? "Scheduled Service (SCH)" : "On-call Service (OC)"}`,
    `Engineer(s): ${f.engineers}`,
    ...(f.machine ? [`Machine: ${f.machine}`] : []),
    ...(f.problems.length ? [`Problem addressed: ${f.problems.join(", ")}`] : []),
    ...(f.comment ? [`Notes: ${f.comment}`] : []),
    "",
    "Kindly confirm and approve this service visit. Thank you!",
  ].join("\n");
}
