"use client";

import { useEffect, useRef } from "react";
import { companyMatch, type Occ } from "@/lib/tasks/data";
import {
  AD_MONTHS, addDays, BS_FIRST_YEAR, BS_LAST_YEAR, BS_MONTHS, calDate, dateOf, fmtADShort, fmtBS, HOLIDAY, monthDays,
  NP_MONTHS, NP_WD, npDigits, occurrences, shiftMonth, state, WD_SHORT, weekday, type Cal,
} from "@/lib/tasks/rules";
import { useLoad, useTasks } from "./context";
import { CompanySelect, DateLine, Icon, Legend, Mark, OccList, PersonSelect, plural } from "./parts";

export function Calendar() {
  const { tasks, today, ui, setUi, completions } = useTasks();
  const { cal, calYM: ym, calSel: sel, calFor, calCo } = ui;
  const len = monthDays(cal, ym.y, ym.m), first = dateOf(cal, ym.y, ym.m, 1), last = dateOf(cal, ym.y, ym.m, len);
  const { data: comps, failed } = useLoad(`${first}|${last}`, () => completions(first, last));
  const grid = useRef<HTMLDivElement>(null);
  const focusDay = useRef("");

  // After an arrow key moves the day, keep the keyboard on it (the month may have changed).
  useEffect(() => {
    if (!focusDay.current || !comps) return;
    grid.current?.querySelector<HTMLElement>(`[data-day="${focusDay.current}"]`)?.focus();
    focusDay.current = "";
  }, [sel, comps]);

  const head = (
    <h1>
      {cal === "BS" ? <><span className="np">{NP_MONTHS[ym.m - 1]} {npDigits(ym.y)}</span> {BS_MONTHS[ym.m - 1]} {ym.y}</> : `${AD_MONTHS[ym.m - 1]} ${ym.y}`}
    </h1>
  );
  const other: Cal = cal === "BS" ? "AD" : "BS";
  const a = calDate(other, first), b = calDate(other, last), names = cal === "BS" ? AD_MONTHS : BS_MONTHS;
  const span = `${names[a.m - 1]} ${a.d}${a.y === b.y ? "" : `, ${a.y}`} – ${names[b.m - 1]} ${b.d}, ${b.y}`;
  const canPrev = cal !== "BS" || ym.y > BS_FIRST_YEAR || ym.m > 1, canNext = cal !== "BS" || ym.y < BS_LAST_YEAR || ym.m < 12;
  const showCal = (next: Cal) => {
    localStorage.setItem("tasks-cal", next);
    const c = calDate(next, sel);
    setUi((u) => ({ ...u, cal: next, calYM: { y: c.y, m: c.m } }));
  };
  const go = (n: number) => setUi((u) => ({ ...u, calYM: shiftMonth(u.calYM.y, u.calYM.m, n) }));
  const goToday = () => { const c = calDate(cal, today); setUi((u) => ({ ...u, calYM: { y: c.y, m: c.m }, calSel: today })); };

  const bar = (
    <header className="bar">
      <div>{head}<p className="lede">{span}</p></div>
      <div className="bar-tools">
        <div className="seg" role="group" aria-label="Calendar">
          {(["BS", "AD"] as const).map((c) => <button type="button" key={c} aria-pressed={cal === c} onClick={() => showCal(c)}>{c} month</button>)}
        </div>
        <button type="button" className="btn quiet" onClick={goToday}>Today</button>
        <button type="button" className="btn quiet icon-only" aria-label="Previous month" disabled={!canPrev} onClick={() => go(-1)}><Icon name="prev" /></button>
        <button type="button" className="btn quiet icon-only" aria-label="Next month" disabled={!canNext} onClick={() => go(1)}><Icon name="next" /></button>
      </div>
    </header>
  );
  if (failed) return <>{bar}<p className="msg error">Couldn’t load the month. Check your connection and try again.</p></>;
  if (!comps) return <>{bar}<p className="loading">Loading the month…</p></>;

  const ts = tasks.filter((t) => (calFor === "all" || t.maker_ids.includes(calFor)) && companyMatch(calCo, t.company));
  const byDay = new Map<string, Occ[]>();
  for (const o of occurrences(ts, comps, first, last)) byDay.set(o.due, [...(byDay.get(o.due) ?? []), o]);
  const cells: (string | null)[] = [...Array<null>(weekday(first)).fill(null), ...Array.from({ length: len }, (_, i) => addDays(first, i))];
  while (cells.length % 7) cells.push(null);
  const selected = byDay.get(sel) ?? [];

  const cell = (d: string | null, key: number) => {
    if (!d) return <div key={key} className="cell blank" role="gridcell" />;
    const items = byDay.get(d) ?? [], states = items.map((o) => state(o, today));
    const lateN = states.filter((s) => s === "overdue" || s === "returned").length, doneN = states.filter((s) => s === "approved").length;
    return (
      <button type="button" role="gridcell" key={key} data-day={d} aria-selected={d === sel}
        className={`cell${weekday(d) === HOLIDAY ? " sat" : ""}${d === today ? " today" : ""}${d === sel ? " selected" : ""}`}
        aria-label={`${fmtBS(d)}, ${fmtADShort(d)}: ${plural(items.length, "task", "tasks")}${lateN ? `, ${lateN} late` : ""}`}
        onClick={() => setUi((u) => ({ ...u, calSel: d }))}>
        <span className="cd"><b>{calDate(cal, d).d}</b><small>{calDate(other, d).d}</small></span>
        <span className="ci">
          {items.slice(0, 3).map((o, i) => <span className="it" key={o.task.id}><Mark s={states[i]} size={12} /><span>{o.task.name}</span></span>)}
          {items.length > 3 && <span className="more">+{items.length - 3} more</span>}
        </span>
        {items.length > 0 && <span className="cc">{lateN ? <b className="late">{lateN} late</b> : doneN === items.length ? <b className="ok">all done</b> : items.length}</span>}
      </button>
    );
  };

  return (
    <>
      {bar}
      <div className="toolbar">
        <PersonSelect value={calFor} onChange={(v) => setUi((u) => ({ ...u, calFor: v }))} />
        <CompanySelect value={calCo} onChange={(v) => setUi((u) => ({ ...u, calCo: v }))} />
        <span className="spacer" />
        <Legend />
      </div>
      <div className="cal-wrap">
        <div className="patro sheet" role="grid" aria-label="Month" ref={grid} onKeyDown={(e) => {
          const step = ({ ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 } as Record<string, number>)[e.key];
          if (!step) return;
          e.preventDefault();
          const n = addDays(sel, step);
          if ((n < first && !canPrev) || (n > last && !canNext)) return;
          focusDay.current = n;
          setUi((u) => ({ ...u, calSel: n, calYM: n < first || n > last ? shiftMonth(u.calYM.y, u.calYM.m, step > 0 ? 1 : -1) : u.calYM }));
        }}>
          <div className="prow wd" role="row">
            {WD_SHORT.map((w, i) => <div role="columnheader" key={w} className={i === HOLIDAY ? "sat" : undefined}><span>{w}</span> <span className="np">{NP_WD[i]}</span></div>)}
          </div>
          {Array.from({ length: cells.length / 7 }, (_, r) => <div className="prow" role="row" key={r}>{cells.slice(r * 7, r * 7 + 7).map(cell)}</div>)}
        </div>
        <section className="group day-panel" aria-live="polite">
          <div className="group-head"><h2><DateLine d={sel} /></h2>{selected.length > 0 && <span className="n">{selected.length}</span>}</div>
          <div className="sheet">
            {selected.length ? <OccList items={selected} />
              : <p className="empty">{weekday(sel) === HOLIDAY ? "Saturday. No tasks are scheduled." : "No tasks fall on this day for these filters."}</p>}
          </div>
        </section>
      </div>
    </>
  );
}
