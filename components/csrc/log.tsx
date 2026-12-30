"use client";

import { useState } from "react";
import { deleteLogEntry, fetchServices, saveLogEntry } from "@/lib/csrc/data";
import { PROBLEM_OPTIONS, machineLabel, splitTroubleshooting, todayIso } from "@/lib/csrc/rules";
import type { Service, VisitType } from "@/lib/csrc/types";
import { message, useCsrc } from "./context";
import { CheckList, EngineerChips, Field, FollowUpAndSpares, Modal, WorkDone, emptyWork, useLoad, type WorkState } from "./ui";

export function LogSheet() {
  const { customers, engineers, humanDate } = useCsrc();
  const [query, setQuery] = useState("");
  const [engineer, setEngineer] = useState("");
  const [customer, setCustomer] = useState("");
  const [type, setType] = useState("");
  const [editing, setEditing] = useState<Service | "new" | null>(null);
  const loaded = useLoad(() => fetchServices({ status: "completed", customerId: customer, type }), [customer, type]);

  const all = (loaded ?? []).filter((v) => !engineer || v.engineers.some((e) => String(e.id) === engineer));
  const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const visits = all.filter((v) => {
    const hay = [v.customer_name, v.problem_with, v.comment, v.machine_model, v.troubleshooting, ...v.engineers.map((e) => e.name)].join(" ").toLowerCase();
    return terms.every((t) => hay.includes(t));
  });

  return (
    <section className="view">
      <div className="row">
        <div><h2>Log sheet</h2><p className="sub">Every completed visit. An engineer&apos;s report appears here as soon as they save it.</p></div>
        <div className="head-tools">
          <input type="search" className="search-in" placeholder="Search customer, problem, comment" aria-label="Search the log" value={query} onChange={(e) => setQuery(e.target.value)} />
          <button type="button" className="btn subtle small" onClick={() => setEditing("new")}>Add an entry</button>
        </div>
      </div>
      <div className="card">
        <div className="grid3" style={{ marginBottom: 4 }}>
          <Field label="Engineer">
            <select value={engineer} onChange={(e) => setEngineer(e.target.value)}>
              <option value="">All engineers</option>{engineers.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}
            </select>
          </Field>
          <Field label="Customer">
            <select value={customer} onChange={(e) => setCustomer(e.target.value)}>
              <option value="">All customers</option>{customers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </Field>
          <Field label="Type">
            <select value={type} onChange={(e) => setType(e.target.value)}><option value="">All</option><option>SCH</option><option>OC</option></select>
          </Field>
        </div>
        {!loaded ? <div className="empty">Loading…</div> : !visits.length ? (
          <div className="empty">{all.length ? "No visits match this search." : "No visits logged yet."}</div>
        ) : (
          <>
            <p className="count-line">{visits.length} {visits.length === 1 ? "visit" : "visits"}</p>
            <table>
              <thead><tr><th>Date</th><th>Engineer(s)</th><th>Customer</th><th>Type</th><th>Machine</th><th>Problem</th><th>Comment</th><th>Feedback</th><th /></tr></thead>
              <tbody>{visits.map((v) => (
                <tr key={v.id}>
                  <td>{humanDate(v.actual_date)}</td>
                  <td>{v.engineers.map((e) => e.name).join(", ") || "—"}</td>
                  <td>{v.customer_name}</td>
                  <td><span className={`stamp ${v.type === "SCH" ? "sch" : "oc"}`}>{v.type}</span></td>
                  <td>{v.machine_model || "—"}</td>
                  <td>{v.problem_with || "—"}</td>
                  <td style={{ maxWidth: 180 }}>{v.comment || "—"}</td>
                  <td>{v.customer_feedback ? "★".repeat(v.customer_feedback) : "—"}</td>
                  <td><button type="button" className="btn small subtle" onClick={() => setEditing(v)}>Edit</button></td>
                </tr>
              ))}</tbody>
            </table>
          </>
        )}
      </div>
      {editing && <EntryForm existing={editing === "new" ? null : editing} onClose={() => setEditing(null)} />}
    </section>
  );
}

/** A visit added by hand, or a correction to one already in the log. */
function EntryForm({ existing, onClose }: { existing: Service | null; onClose: () => void }) {
  const { me, customers, engineers, toast, changed } = useCsrc();
  const [customerId, setCustomerId] = useState(existing?.customer_id ?? customers[0]?.id);
  const customer = customers.find((c) => c.id === customerId);
  const [machineId, setMachineId] = useState(String(existing?.machine_id ?? ""));
  const [engineerIds, setEngineerIds] = useState<number[]>(existing ? existing.engineers.map((e) => e.id) : customer?.assigned_engineers ?? []);
  const [date, setDate] = useState(existing?.actual_date ?? todayIso());
  const [work, setWork] = useState<WorkState>(() => {
    if (!existing) return emptyWork("SCH");
    const { checked, others } = splitTroubleshooting(existing.troubleshooting);
    return {
      type: existing.type, checked, lines: others.length ? others : [""],
      problems: existing.problem_with ? existing.problem_with.split(", ") : [],
      comment: existing.comment ?? "", followUp: existing.follow_up === "Yes" ? "Yes" : "No",
      spares: existing.spares_changed === "Yes" ? "Yes" : "No", spareNames: existing.spares_names ?? "",
    };
  });
  const [busy, setBusy] = useState(false);
  const set = (patch: Partial<WorkState>) => setWork((w) => ({ ...w, ...patch }));

  async function act(fn: () => Promise<void>, done: string) {
    setBusy(true);
    try {
      await fn();
      toast(done);
      changed();
      onClose();
    } catch (e) { toast(message(e)); setBusy(false); }
  }

  function save() {
    const ids = engineerIds.filter((id) => engineers.some((e) => e.id === id));
    if (!customerId || !ids.length || !date) return toast("Pick a customer, at least one engineer, and a date.");
    const extra = work.lines.filter((l) => l.trim());
    act(() => saveLogEntry(me, existing?.id ?? null, {
      customerId, engineerIds: ids, date, type: work.type, machine_id: machineId, problem_with: work.problems,
      // On SCH, keep older free-text lines that are not checklist items, so editing does not wipe them.
      troubleshooting: work.type === "SCH" ? [...work.checked, ...extra] : extra,
      comment: work.comment.trim(), follow_up: work.followUp, spares_changed: work.spares, spares_names: work.spareNames.trim(),
    }), existing ? "Log entry updated." : "Added to log.");
  }

  return (
    <Modal title={existing ? "Edit log entry" : "Add log entry manually"}
      subtitle={existing ? "Editing a completed visit already in the log sheet." : "For a visit that was never assigned through the system — e.g. backfilling history."}
      onClose={onClose}
      footer={<>
        {existing && <button type="button" className="btn warn ghost" style={{ marginRight: "auto" }} disabled={busy}
          onClick={() => { if (confirm("Delete this log entry? This cannot be undone.")) act(() => deleteLogEntry(existing.id), "Log entry deleted."); }}>Delete</button>}
        <button type="button" className="btn subtle" onClick={onClose}>Cancel</button>
        <button type="button" className="btn" onClick={save} disabled={busy}>{existing ? "Save changes" : "Save to log"}</button>
      </>}>
      <div className="grid2">
        <Field label="Customer">
          <select value={customerId ?? ""} onChange={(e) => {
            const next = customers.find((c) => c.id === Number(e.target.value));
            setCustomerId(Number(e.target.value)); setMachineId("");
            if (!existing) setEngineerIds(next?.assigned_engineers ?? []);
          }}>
            {/* A removed customer is no longer in the list; keep it selectable so editing does not move the visit. */}
            {existing && !customers.some((c) => c.id === existing.customer_id) && <option value={existing.customer_id}>{existing.customer_name}</option>}
            {customers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </Field>
        <Field label="Machine (optional)">
          <select value={machineId} onChange={(e) => setMachineId(e.target.value)}>
            <option value="">—</option>
            {customer?.machines.map((m) => <option key={m.id} value={m.id}>{machineLabel(m)}</option>)}
          </select>
        </Field>
      </div>
      <Field label="Engineer(s)"><EngineerChips usual={customer?.assigned_engineers ?? []} value={engineerIds} onChange={setEngineerIds} /></Field>
      <div className="grid2">
        <Field label="Date"><input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
        <Field label="Visit type">
          <select value={work.type} onChange={(e) => set({ type: e.target.value as VisitType })}>
            <option value="SCH">SCH — Scheduled</option><option value="OC">OC — On-call</option>
          </select>
        </Field>
      </div>
      <Field label="Problem with">
        <CheckList options={PROBLEM_OPTIONS.map((p) => ({ id: p, label: p }))} value={work.problems} onChange={(v) => set({ problems: v as string[] })} />
      </Field>
      <WorkDone work={work} set={set} />
      <Field label="Comment"><textarea rows={2} placeholder="e.g. Jobs printed, now ok." value={work.comment} onChange={(e) => set({ comment: e.target.value })} /></Field>
      <FollowUpAndSpares work={work} set={set} />
    </Modal>
  );
}
