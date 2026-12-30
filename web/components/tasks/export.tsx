"use client";

// PDF export: overdue and the next working day's tasks, one section per person.
import { useState } from "react";
import { CO_SHORT, type Completion, type Occ, type Person } from "@/lib/tasks/data";
import {
  addDays, diffDays, fmtADShort, fmtBS, HOLIDAY, nextWorkingDay, occurrences, state, toBS, weekday, WEEKDAYS,
} from "@/lib/tasks/rules";
import { useTasks } from "./context";

type Section = { person: Person; overdue: Occ[]; today: Occ[]; next: Occ[] };

async function buildPdf(sections: Section[], today: string, nextDay: string, withToday: boolean, preparedBy: string) {
  const [{ jsPDF }, { default: autoTable }] = await Promise.all([import("jspdf"), import("jspdf-autotable")]);
  const doc = new jsPDF({ unit: "pt", format: "a4" });
  const INK: [number, number, number] = [29, 32, 36], MUTED: [number, number, number] = [85, 90, 98], W = doc.internal.pageSize.getWidth(), H = doc.internal.pageSize.getHeight();
  doc.setFont("helvetica", "bold"); doc.setFontSize(17); doc.setTextColor(...INK);
  doc.text(`Overdue and ${WEEKDAYS[weekday(nextDay)]}'s tasks`, 40, 48);
  doc.setFont("helvetica", "normal"); doc.setFontSize(9.5); doc.setTextColor(...MUTED);
  doc.text(`Today ${fmtBS(today)} (${fmtADShort(today)})     Next working day ${fmtBS(nextDay)} (${fmtADShort(nextDay)})     Prepared by ${preparedBy}`, 40, 66);
  let y = 88;
  const table = (title: string, rows: Occ[], lateCol: boolean) => {
    if (!rows.length) return;
    if (y > H - 120) { doc.addPage(); y = 50; }
    doc.setFont("helvetica", "bold"); doc.setFontSize(10.5); doc.setTextColor(...(lateCol ? [179, 52, 58] as [number, number, number] : INK));
    doc.text(`${title} (${rows.length})`, 40, y); y += 6;
    autoTable(doc, {
      startY: y, theme: "grid", margin: { left: 40, right: 40 },
      styles: { fontSize: 9, cellPadding: 4, textColor: INK, lineColor: [226, 228, 223], lineWidth: 0.5, overflow: "linebreak" },
      headStyles: { fillColor: [36, 39, 43], textColor: [255, 255, 255], fontStyle: "bold" },
      head: [["Task", "Due (BS)", "Due (AD)", ...(lateCol ? ["Late"] : []), "Reporting to", "Company"]],
      body: rows.map((o) => [o.task.name, fmtBS(o.due, false), fmtADShort(o.due, false), ...(lateCol ? [`${diffDays(today, o.due)} d`] : []), o.task.reporting_to || "–", CO_SHORT[o.task.company]]),
      columnStyles: { 0: { cellWidth: 190 } },
    });
    y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 16;
  };
  for (const s of sections) {
    if (!s.overdue.length && !s.next.length && !s.today.length) continue;
    if (y > H - 140) { doc.addPage(); y = 50; }
    doc.setFillColor(200, 35, 122); doc.rect(40, y - 11, 4, 15, "F");
    doc.setFont("helvetica", "bold"); doc.setFontSize(13); doc.setTextColor(...INK); doc.text(s.person.full_name, 50, y); y += 16;
    table("Overdue", s.overdue, true);
    if (withToday) table("Due today, not finished", s.today, false);
    table(`Due ${WEEKDAYS[weekday(nextDay)]}`, s.next, false);
  }
  if (y === 88) { doc.setFontSize(11); doc.setTextColor(...MUTED); doc.text("Nothing overdue or due on the next working day.", 40, y); }
  const n = doc.getNumberOfPages();
  for (let i = 1; i <= n; i++) { doc.setPage(i); doc.setFontSize(8); doc.setTextColor(120); doc.text(`Page ${i} of ${n}`, W - 40, H - 20, { align: "right" }); }
  return doc.output("blob");
}

export function ExportPanel({ comps }: { comps: Completion[] }) {
  const { me, people, tasks, today } = useTasks();
  const [who, setWho] = useState("all");
  const [withToday, setWithToday] = useState(false);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const nextDay = nextWorkingDay(today);
  const makers = people.filter((p) => p.active && tasks.some((t) => t.active && t.maker_ids.includes(p.id)));
  const occ = occurrences(tasks, comps, addDays(today, -45), nextDay);
  const open = (o: Occ) => ["overdue", "returned", "pending"].includes(state(o, today));
  const sections: Section[] = (who === "all" ? makers : makers.filter((p) => p.id === who)).map((p) => {
    const mine = occ.filter((o) => o.task.maker_ids.includes(p.id));
    return {
      person: p,
      overdue: mine.filter((o) => o.due < today && open(o)).sort((a, b) => a.due.localeCompare(b.due)),
      today: withToday ? mine.filter((o) => o.due === today && open(o)) : [],
      next: mine.filter((o) => o.due === nextDay && open(o)),
    };
  });
  const sum = (k: "overdue" | "today" | "next") => sections.reduce((n, s) => n + s[k].length, 0);
  const dayName = WEEKDAYS[weekday(nextDay)];
  const fileName = () => {
    const b = toBS(today), name = who === "all" ? "everyone" : people.find((p) => p.id === who)?.username ?? "person";
    return `tasks-${b.y}-${String(b.m).padStart(2, "0")}-${String(b.d).padStart(2, "0")}-${name}.pdf`;
  };
  const canShare = typeof navigator !== "undefined" && !!navigator.canShare?.({ files: [new File([""], "x.pdf", { type: "application/pdf" })] });
  const go = async (share: boolean) => {
    setError(""); setBusy(share ? "share" : "dl");
    try {
      const blob = await buildPdf(sections, today, nextDay, withToday, me.full_name);
      if (share) await navigator.share({ files: [new File([blob], fileName(), { type: "application/pdf" })], title: "Overdue and upcoming tasks" });
      else {
        const url = URL.createObjectURL(blob), a = Object.assign(document.createElement("a"), { href: url, download: fileName() });
        document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 1e4);
      }
    } catch (e) {
      if ((e as Error).name !== "AbortError") setError("Couldn’t make the PDF. Check your connection and try again.");
    }
    setBusy("");
  };
  return (
    <>
      <p>One section per person with their overdue tasks and what’s due on {dayName}, {fmtBS(nextDay, false)} ({fmtADShort(nextDay, false)}){weekday(addDays(today, 1)) === HOLIDAY ? ", the next working day after Saturday" : ""}.</p>
      <label className="field"><span className="flabel">For</span>
        <select value={who} onChange={(e) => setWho(e.target.value)}>
          <option value="all">Everyone, one section each</option>
          {makers.map((p) => <option key={p.id} value={p.id}>{p.full_name} only</option>)}
        </select>
      </label>
      <label className="check"><input type="checkbox" checked={withToday} onChange={(e) => setWithToday(e.target.checked)} /> Also include today’s unfinished tasks</label>
      <p className="count-line"><b className="late">{sum("overdue")} overdue</b>{withToday ? ` · ${sum("today")} open today` : ""} · {sum("next")} due {dayName}</p>
      <div className="form-actions">
        {canShare && <button type="button" className="btn quiet" disabled={!!busy} onClick={() => go(true)}>{busy === "share" ? "Preparing…" : "Share"}</button>}
        <button type="button" className="btn" disabled={!!busy} onClick={() => go(false)}>{busy === "dl" ? "Preparing…" : "Download PDF"}</button>
      </div>
      {error && <p className="err" role="alert">{error}</p>}
    </>
  );
}
