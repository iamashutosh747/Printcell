"use client";

// Weekly figures under the Tasks counts: what fell due, and whether it was done in time.
import { addDays, fmtADShort, occurrences } from "@/lib/tasks/rules";
import type { Task } from "@/lib/tasks/data";
import { trend } from "@/lib/spark";
import { Card, HBars, Kpis } from "../dash";
import { useLoad, useTasks } from "./context";

const WEEKS = 8;
const dayOf = (at: string) => new Date(at).toLocaleDateString("en-CA", { timeZone: "Asia/Kathmandu" });

export function TaskTrends({ tasks, who }: { tasks: Task[]; who: string }) {
  const { admin, today, completions, personName } = useTasks();
  // Complete weeks only, ending yesterday.
  const first = addDays(today, -7 * WEEKS), last = addDays(today, -1);
  const { data: comps } = useLoad(`trend|${first}|${last}`, () => completions(first, last));
  if (!comps) return null;

  const weeks = Array.from({ length: WEEKS }, (_, i) => {
    const from = addDays(first, i * 7);
    const due = occurrences(tasks, comps, from, addDays(from, 6));
    const onTime = due.filter((o) => o.completion && o.completion.status !== "returned" && o.completion.submitted_at && dayOf(o.completion.submitted_at) <= o.due);
    const missed = due.filter((o) => !onTime.includes(o));
    return { from, due: due.length, missed, share: due.length ? Math.round((onTime.length / due.length) * 100) : null };
  });
  if (!weeks.some((w) => w.due)) return null;

  // Start at the first week that had anything due.
  const seen = weeks.slice(weeks.findIndex((w) => w.due));
  const since = fmtADShort(seen[0].from, false);
  const latest = weeks[weeks.length - 1];
  const byPerson = new Map<string, number>();
  for (const o of weeks.flatMap((w) => w.missed)) for (const id of o.task.maker_ids) byPerson.set(id, (byPerson.get(id) ?? 0) + 1);
  const people = [...byPerson].sort((a, b) => b[1] - a[1]).slice(0, 8);

  return (
    <>
      <Kpis items={[
        { label: "Done on time, last 7 days", value: latest.share === null ? "–" : `${latest.share}%`, note: "of tasks that fell due",
          spark: trend(seen.filter((w) => w.share !== null).map((w) => ({ date: w.from, value: w.share! })), since, (n) => `${n} points`) },
        { label: "Late or missed, last 7 days", value: latest.missed.length, note: "not marked done by the due date", tone: latest.missed.length ? "bad" : undefined,
          spark: trend(seen.map((w) => ({ date: w.from, value: w.missed.length })), since) },
        { label: "Fell due, last 7 days", value: latest.due, note: "tasks", spark: trend(seen.map((w) => ({ date: w.from, value: w.due })), since) },
      ]} />
      {admin && who === "all" && people.length > 0 && (
        <div className="d-cards">
          <Card title={`Late or missed by person, last ${WEEKS} weeks`} wide>
            <HBars rows={people.map(([id, n]) => ({ label: personName(id), value: n, text: String(n), color: "var(--bad)" }))} />
          </Card>
        </div>
      )}
    </>
  );
}
