"use client";

import { useState } from "react";
import { completeService, fetchServices } from "@/lib/csrc/data";
import { cacheGet, cacheSet, outboxAdd, outboxFor, type QueuedReport } from "@/lib/csrc/offline";
import { PROBLEM_OPTIONS, daysBetween, machineLabel, shareMessage, todayIso } from "@/lib/csrc/rules";
import type { Service, VisitType } from "@/lib/csrc/types";
import { message, useCsrc } from "./context";
import { CheckList, Field, FollowUpAndSpares, Modal, WorkDone, emptyWork, useLoad, type WorkState } from "./ui";

/** The live list when there is signal, otherwise the last one saved on this device. */
function useVisits(status: "scheduled" | "completed") {
  const { owner, online, version } = useCsrc();
  // The outbox is read on its own, so a report just saved offline shows at once
  // instead of after the network attempts for the list have given up.
  const queued = useLoad(async () => (await outboxFor(owner)).map((i) => ({ ...i.payload, outboxId: i.id })), []);
  // The copy saved on this device shows first; the live list replaces it when the network answers.
  const saved = useLoad(async () => (await cacheGet<Service[]>(owner, status)) ?? null, []);
  const live = useLoad(async () => {
    try {
      const live = await fetchServices({ status });
      await cacheSet(owner, status, live);
      return live;
    } catch {
      return (await cacheGet<Service[]>(owner, status)) ?? [];
    }
  }, [online]);
  const list = live ?? saved;
  return list && queued ? { list, queued } : null;
}

export function MyVisits() {
  const { me, online, humanDate } = useCsrc();
  const data = useVisits("scheduled");
  const [report, setReport] = useState<Service | null>(null);
  const [share, setShare] = useState("");
  const today = todayIso();
  const queuedIds = new Set(data?.queued.map((q) => q.serviceId));
  const list = (data?.list ?? []).filter((s) => !queuedIds.has(s.id)).sort((a, b) => a.scheduled_date.localeCompare(b.scheduled_date));
  const groups: [string, Service[]][] = [
    ["Late", list.filter((s) => s.scheduled_date < today)],
    ["Today", list.filter((s) => s.scheduled_date === today)],
    ["Coming up", list.filter((s) => s.scheduled_date > today)],
  ];

  return (
    <section className="view">
      <div className="row"><div><h2>My visits</h2><p className="sub">Fill in the report when a job is done. It goes to the log sheet, even with no signal.</p></div></div>
      {!data ? <div className="empty">Loading…</div> : (
        <>
          {!online && <div className="note" style={{ marginBottom: 12 }}>You&apos;re offline — showing your last-loaded schedule.</div>}
          {queuedIds.size > 0 && <div className="note" style={{ marginBottom: 14 }}>{queuedIds.size} {queuedIds.size === 1 ? "report is" : "reports are"} saved on this phone and will send when you&apos;re back online.</div>}
          {!list.length && !queuedIds.size ? <div className="empty">Nothing assigned right now.</div> : groups
            .filter(([title, g]) => g.length || title === "Today")
            .map(([title, g]) => (
              <section className="visit-group" key={title}>
                <h3 className="group-h">{title} <span>{g.length}</span></h3>
                {!g.length ? <p className="group-empty">No visits today.</p> : (
                  <div className="visits">{g.map((s) => {
                    const late = s.scheduled_date < today ? daysBetween(s.scheduled_date, today) : 0;
                    const mates = s.engineers.filter((e) => e.id !== me.engineer_id).map((e) => e.name);
                    return (
                      <article key={s.id} className={`visit${late ? " is-late" : ""}`}>
                        <div className="visit-top">
                          <span className={`stamp ${s.type === "SCH" ? "sch" : "oc"}`}>{s.type === "SCH" ? "Scheduled" : "On call"}</span>
                          <span className="visit-when">
                            {late > 0 && <span className="stamp overdue">{late} {late === 1 ? "day" : "days"} late</span>}
                            {s.scheduled_date === today ? "Today" : humanDate(s.scheduled_date)}
                          </span>
                        </div>
                        <h4>{s.customer_name}</h4>
                        <div className="kv">
                          {s.customer_address && <div>{s.customer_address}</div>}
                          {(s.contact_person || s.customer_phone) && (
                            <div>{s.contact_person}{s.customer_phone && <> · <a href={`tel:${s.customer_phone.replace(/[^\d+]/g, "")}`}>{s.customer_phone}</a></>}</div>
                          )}
                          {s.machine_model && <div>{s.machine_brand} {s.machine_model}</div>}
                          {mates.length > 0 && <div>With {mates.join(", ")}</div>}
                        </div>
                        <button type="button" className="btn" onClick={() => setReport(s)}>Fill in report</button>
                      </article>
                    );
                  })}</div>
                )}
              </section>
            ))}
        </>
      )}
      {report && <ReportForm service={report} onClose={() => setReport(null)} onSaved={(text) => { setReport(null); setShare(text); }} />}
      {share && <ShareMessage text={share} onClose={() => setShare("")} />}
    </section>
  );
}

/** The field trip report that completes a visit. */
function ReportForm({ service, onClose, onSaved }: { service: Service; onClose: () => void; onSaved: (share: string) => void }) {
  const { me, owner, customers, humanDate, toast, changed, refreshPending } = useCsrc();
  const customer = customers.find((c) => c.id === service.customer_id);
  const machines = customer?.machines
    ?? (service.machine_id ? [{ id: service.machine_id, brand: service.machine_brand, model: service.machine_model ?? "", serial_no: null, install_date: null }] : []);
  const [machineId, setMachineId] = useState(String(machines[0]?.id ?? ""));
  const [date, setDate] = useState(todayIso());
  const [work, setWork] = useState<WorkState>(() => emptyWork(service.type));
  const [busy, setBusy] = useState(false);
  const set = (patch: Partial<WorkState>) => setWork((w) => ({ ...w, ...patch }));

  async function save() {
    setBusy(true);
    const payload: QueuedReport = {
      serviceId: service.id, customer_name: service.customer_name, scheduled_date: service.scheduled_date,
      type: work.type, machine_id: machineId, actual_date: date, problem_with: work.problems,
      troubleshooting: work.type === "SCH" ? work.checked : work.lines.filter((l) => l.trim()),
      comment: work.comment.trim(), follow_up: work.followUp, spares_changed: work.spares, spares_names: work.spareNames.trim(),
    };
    const machine = machines.find((m) => String(m.id) === machineId);
    const text = shareMessage({
      customer: service.customer_name ?? "", date: humanDate(date), type: work.type,
      engineers: service.engineers.map((e) => e.name).join(", ") || me.full_name,
      machine: machine ? machineLabel(machine) : "", problems: work.problems, comment: payload.comment,
    });
    try {
      if (!navigator.onLine) throw new TypeError("offline");
      await completeService(service.id, payload);
      toast("Visit saved to the log sheet.");
    } catch (e) {
      if (navigator.onLine && !/fetch|network/i.test(message(e))) { toast(message(e)); setBusy(false); return; }
      try {
        await outboxAdd(owner, payload);
      } catch {
        toast("Could not save on this device. Keep this form open and try again with signal.");
        setBusy(false);
        return;
      }
      await refreshPending();
      toast("No connection — saved on this device. It'll sync automatically once you're back online.");
    }
    changed();
    onSaved(text);
  }

  return (
    <Modal title="Field trip report" subtitle={`${service.customer_name} · ${humanDate(service.scheduled_date)}`} onClose={onClose} footer={<>
      <button type="button" className="btn subtle" onClick={onClose}>Cancel</button>
      <button type="button" className="btn" onClick={save} disabled={busy}>Save report</button>
    </>}>
      <div className="grid2">
        <Field label="Service type">
          <select value={work.type} onChange={(e) => set({ type: e.target.value as VisitType })}>
            <option value="SCH">SCH — Scheduled</option><option value="OC">OC — On-call</option>
          </select>
        </Field>
        <Field label="Machine">
          <select value={machineId} onChange={(e) => setMachineId(e.target.value)}>
            {machines.map((m) => <option key={m.id} value={m.id}>{machineLabel(m)}</option>)}
            {!machines.length && <option value="">No machine on file</option>}
          </select>
        </Field>
      </div>
      <Field label="Date completed"><input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
      <Field label="Problem with">
        <CheckList options={PROBLEM_OPTIONS.map((p) => ({ id: p, label: p }))} value={work.problems} onChange={(v) => set({ problems: v as string[] })} />
      </Field>
      <WorkDone work={work} set={set} />
      <Field label="Engineer's comment"><textarea rows={2} placeholder="e.g. Jobs printed, now ok." value={work.comment} onChange={(e) => set({ comment: e.target.value })} /></Field>
      <FollowUpAndSpares work={work} set={set} />
    </Modal>
  );
}

function ShareMessage({ text, onClose }: { text: string; onClose: () => void }) {
  const { toast } = useCsrc();
  async function copy() {
    try { await navigator.clipboard.writeText(text); toast("Copied — paste it in the Viber group."); }
    catch { toast("Could not copy automatically — select the text and copy manually."); }
  }
  return (
    <Modal title="Message for the customer" subtitle="Copy this and paste it into the customer's Viber group." onClose={onClose} footer={<>
      <button type="button" className="btn subtle" onClick={onClose}>Close</button>
      <button type="button" className="btn" onClick={copy}>Copy message</button>
    </>}>
      <textarea id="share-text" rows={11} readOnly value={text} />
    </Modal>
  );
}

export function MyHistory() {
  const { online, humanDate } = useCsrc();
  const data = useVisits("completed");
  const rows = data ? [
    ...data.queued.map((q) => ({ key: `q${q.outboxId}`, pending: true, date: q.actual_date, customer: q.customer_name, type: q.type, machine: null, problem: q.problem_with.join(", "), comment: q.comment, stars: null })),
    ...data.list.map((v) => ({ key: `s${v.id}`, pending: false, date: v.actual_date, customer: v.customer_name, type: v.type, machine: v.machine_model, problem: v.problem_with, comment: v.comment, stars: v.customer_feedback })),
  ] : [];
  return (
    <section className="view">
      <div className="row"><div><h2>My history</h2><p className="sub">Every visit you&apos;ve reported.</p></div></div>
      <div className="card">
        {!data ? <div className="empty">Loading…</div> : (
          <>
            {!online && <div className="note" style={{ marginBottom: 12 }}>You&apos;re offline — showing your last-loaded history.</div>}
            {!rows.length ? <div className="empty">Nothing here yet.</div> : (
              <table>
                <thead><tr><th>Date</th><th>Customer</th><th>Type</th><th>Machine</th><th>Problem</th><th>Comment</th><th>Feedback</th></tr></thead>
                <tbody>{rows.map((r) => (
                  <tr key={r.key}>
                    <td>{r.pending ? <span className="stamp pending">Waiting to sync</span> : humanDate(r.date)}</td>
                    <td>{r.customer}</td>
                    <td><span className={`stamp ${r.type === "SCH" ? "sch" : "oc"}`}>{r.type}</span></td>
                    <td>{r.machine || "—"}</td><td>{r.problem || "—"}</td>
                    <td style={{ maxWidth: 200 }}>{r.comment || "—"}</td>
                    <td>{r.stars ? "★".repeat(r.stars) : "—"}</td>
                  </tr>
                ))}</tbody>
              </table>
            )}
          </>
        )}
      </div>
    </section>
  );
}
