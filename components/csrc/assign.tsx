"use client";

import { useState } from "react";
import { fmtIso } from "@/lib/csrc/bs-calendar";
import { checkEngineerLimit, createAssignment, fetchDayLoads, fetchServices, removeScheduled, updateAssignmentEngineers } from "@/lib/csrc/data";
import { MAX_CUSTOMERS_PER_DAY, engineerAtLimit, machineLabel, todayIso, weekDates, type DayLoads } from "@/lib/csrc/rules";
import type { Customer, Service, VisitType } from "@/lib/csrc/types";
import { message, useCsrc } from "./context";
import { EngineerChips, Field, IconCheck, IconX, toggle, useLoad } from "./ui";

const WEEKDAYS = ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"];
const dayMonth = (d: Date) => d.toLocaleDateString("en-GB", { day: "2-digit", month: "short" });

export function Assign() {
  const { customers, humanDate, toast, changed } = useCsrc();
  const [offset, setOffset] = useState(0);
  const week = weekDates(todayIso(), offset);
  const data = useLoad(async () => {
    const [scheduled, loads] = await Promise.all([
      fetchServices({ status: "scheduled" }),
      fetchDayLoads(fmtIso(week[0]), fmtIso(week[5])),
    ]);
    return { scheduled, loads };
  }, [offset]);

  async function remove(svc: Service) {
    try {
      await removeScheduled(svc.id);
      changed();
      toast("Visit removed: " + (svc.customer_name || ""), async () => {
        try {
          await createAssignment({ customerId: svc.customer_id, machineId: svc.machine_id, type: svc.type,
            date: svc.scheduled_date, engineerIds: svc.engineers.map((e) => e.id) });
          toast("Visit put back.");
          changed();
        } catch (e) { toast(message(e)); }
      });
    } catch (e) { toast(message(e)); }
  }

  // The due list is always this real week, whichever week's columns are shown, so you can plan ahead.
  const thisWeek = weekDates(todayIso(), 0);
  const [from, to] = [fmtIso(thisWeek[0]), fmtIso(thisWeek[5])];
  const due = customers
    .filter((c) => c.sch_status === "overdue" || (c.next_due_date && c.next_due_date >= from && c.next_due_date <= to))
    .sort((a, b) => Number(b.sch_status === "overdue") - Number(a.sch_status === "overdue")
      || (a.next_due_date || "").localeCompare(b.next_due_date || ""));
  const upcoming = [...(data?.scheduled ?? [])].sort((a, b) => a.scheduled_date.localeCompare(b.scheduled_date));

  return (
    <section className="view">
      <div className="row">
        <div>
          <h2>Assign visits</h2>
          <p className="sub">A scheduled (SCH) visit is due 21 days after the customer&apos;s last one. Tick engineers in a day, then Assign. An engineer can be on at most {MAX_CUSTOMERS_PER_DAY} customers a day.</p>
        </div>
        <div className="period-nav">
          <button type="button" className="btn subtle small" onClick={() => setOffset(offset - 1)} aria-label="Previous week">‹</button>
          <div className="lbl">{dayMonth(week[0])} – {dayMonth(week[5])}</div>
          <button type="button" className="btn subtle small" onClick={() => setOffset(offset + 1)} aria-label="Next week">›</button>
        </div>
      </div>

      <div className="card">
        <h3>Due or overdue for a scheduled visit</h3>
        <div style={{ overflowX: "auto" }}>
          {!data ? <div className="empty">Loading…</div> : !due.length ? (
            <div className="empty"><div className="big"><IconCheck /></div>Nothing overdue or due this week.</div>
          ) : (
            <table className="assign-grid" style={{ minWidth: 880 }}>
              <thead><tr><th>Customer</th>{week.map((d) => (
                <th key={fmtIso(d)} style={{ textAlign: "center" }}>{WEEKDAYS[d.getDay()]}<br />
                  <span style={{ fontSize: 11, fontWeight: 400 }}>{dayMonth(d)}</span></th>
              ))}</tr></thead>
              <tbody>{due.map((c) => (
                <tr key={c.id}>
                  <td className="assign-cust">
                    <b>{c.name}</b>
                    <div className="assign-machine">{c.machines.map((m) => m.model).join(", ")}</div>
                    <div>{c.sch_status === "overdue" ? <span className="stamp overdue">Overdue</span>
                      : <span className="stamp due-soon">{humanDate(c.next_due_date)}</span>}</div>
                  </td>
                  {week.map((d) => {
                    const date = fmtIso(d);
                    const existing = data.scheduled.find((s) => s.customer_id === c.id && s.scheduled_date === date);
                    const ids = existing?.engineers.map((e) => e.id) ?? [];
                    return <DayCell key={`${date}:${existing?.id}:${ids.join()}`} customer={c} date={date} existing={existing}
                      loads={data.loads} onRemove={remove} />;
                  })}
                </tr>
              ))}</tbody>
            </table>
          )}
        </div>
      </div>

      <OnCall />

      <div className="card">
        <h3>All booked visits not yet done</h3>
        {!data ? <div className="empty">Loading…</div> : !upcoming.length ? <div className="empty">Nothing scheduled yet.</div> : (
          <table>
            <thead><tr><th>Date</th><th>Customer</th><th>Engineer(s)</th><th>Type</th><th /></tr></thead>
            <tbody>{upcoming.map((s) => (
              <tr key={s.id}>
                <td>{humanDate(s.scheduled_date)}</td>
                <td>{s.customer_name}</td>
                <td>{s.engineers.map((e) => e.name).join(", ") || <i>unassigned</i>}</td>
                <td><span className={`stamp ${s.type === "SCH" ? "sch" : "oc"}`}>{s.type}</span></td>
                <td><button type="button" className="icon-btn" onClick={() => remove(s)} aria-label="Remove this visit" title="Remove"><IconX /></button></td>
              </tr>
            ))}</tbody>
          </table>
        )}
      </div>
    </section>
  );
}

function DayCell({ customer, date, existing, loads, onRemove }: {
  customer: Customer; date: string; existing?: Service; loads: DayLoads; onRemove: (s: Service) => void;
}) {
  const { engineers, humanDate, toast, changed } = useCsrc();
  const saved = existing?.engineers.map((e) => e.id) ?? [];
  const [picked, setPicked] = useState<number[]>(saved);
  const [busy, setBusy] = useState(false);

  async function save() {
    if (!picked.length) return toast("Check at least one engineer first.");
    setBusy(true);
    try {
      await checkEngineerLimit(date, humanDate(date), customer.id, picked, engineers);
      if (existing) await updateAssignmentEngineers(existing.id, picked);
      else await createAssignment({ customerId: customer.id, machineId: null, type: "SCH", date, engineerIds: picked });
      toast(existing ? "Updated." : "Assigned.");
      changed();
    } catch (e) { toast(message(e)); }
    setBusy(false);
  }

  return (
    <td className={`assign-daycell${existing ? " assigned" : ""}`}>
      <div className="eng-mini-select">
        {engineers.map((e) => {
          const full = !saved.includes(e.id) && engineerAtLimit(loads, date, customer.id, e.id);
          return (
            <label key={e.id} className={`mini-chip${picked.includes(e.id) ? " checked" : ""}${full ? " full" : ""}`}
              title={full ? `${e.name} — already on ${MAX_CUSTOMERS_PER_DAY} customers this day` : e.name}>
              <input type="checkbox" checked={picked.includes(e.id)} disabled={full} onChange={() => setPicked(toggle(picked, e.id))} />
              {e.name.split(" ")[0].slice(0, 3)}
            </label>
          );
        })}
      </div>
      <div style={{ display: "flex", gap: 4, justifyContent: "center" }}>
        <button type="button" className="btn subtle small" onClick={save} disabled={busy}>{existing ? "Update" : "Assign"}</button>
        {existing && <button type="button" className="icon-btn" onClick={() => onRemove(existing)} aria-label="Remove this visit" title="Remove"><IconX /></button>}
      </div>
    </td>
  );
}

function OnCall() {
  const { customers, engineers, humanDate, toast, changed, version } = useCsrc();
  const [date, setDate] = useState(todayIso());
  const [chosenCustomer, setChosenCustomer] = useState<number | null>(null);
  const customer = customers.find((c) => c.id === chosenCustomer) ?? customers[0];
  const [machineId, setMachineId] = useState("");
  const [type, setType] = useState<VisitType>("OC");
  // null = not touched yet, so the customer's usual engineers are ticked.
  const [chosen, setChosen] = useState<number[] | null>(null);
  const [busy, setBusy] = useState(false);
  const loads = useLoad(() => (date ? fetchDayLoads(date, date) : Promise.resolve({})), [date, version]);
  const full = customer && loads ? engineers.filter((e) => engineerAtLimit(loads, date, customer.id, e.id)).map((e) => e.id) : [];
  const picked = (chosen ?? customer?.assigned_engineers ?? []).filter((id) => !full.includes(id) && engineers.some((e) => e.id === id));

  async function add() {
    if (!date || !customer || !picked.length) return toast("Fill in date, customer, and at least one engineer.");
    setBusy(true);
    try {
      await checkEngineerLimit(date, humanDate(date), customer.id, picked, engineers);
      await createAssignment({ customerId: customer.id, machineId: machineId ? Number(machineId) : null, type, date, engineerIds: picked });
      toast("Added to schedule.");
      setChosen(null);
      changed();
    } catch (e) { toast(message(e)); }
    setBusy(false);
  }

  return (
    <div className="card">
      <h3>Book an on-call or extra visit</h3>
      <div className="grid2">
        <Field label="Date"><input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
        <Field label="Customer">
          <select value={customer?.id ?? ""} onChange={(e) => { setChosenCustomer(Number(e.target.value)); setMachineId(""); setChosen(null); }}>
            {customers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </Field>
      </div>
      <div className="grid2">
        <Field label="Machine (optional)">
          <select value={machineId} onChange={(e) => setMachineId(e.target.value)}>
            <option value="">—</option>
            {customer?.machines.map((m) => <option key={m.id} value={m.id}>{machineLabel(m)}</option>)}
          </select>
        </Field>
        <Field label="Visit type">
          <select value={type} onChange={(e) => setType(e.target.value as VisitType)}>
            <option value="OC">OC — On-call</option><option value="SCH">SCH — Scheduled</option>
          </select>
        </Field>
      </div>
      <Field label="Engineers on this visit">
        <EngineerChips usual={customer?.assigned_engineers ?? []} value={picked} full={full} onChange={setChosen} />
      </Field>
      <button type="button" className="btn" onClick={add} disabled={busy}>Add to schedule</button>
    </div>
  );
}
