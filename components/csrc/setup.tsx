"use client";

import { useState } from "react";
import { deactivateCustomer, deactivateEngineer, saveCustomer, saveEngineer, type CustomerForm } from "@/lib/csrc/data";
import { MACHINE_BRANDS } from "@/lib/csrc/rules";
import type { Customer, Engineer, Machine } from "@/lib/csrc/types";
import { message, useCsrc } from "./context";
import { CheckList, Field, IconX, Modal } from "./ui";

export function Setup() {
  const { customers, engineers, humanDate, toast, changed } = useCsrc();
  const [engineer, setEngineer] = useState<Engineer | "new" | null>(null);
  const [customer, setCustomer] = useState<Customer | "new" | null>(null);

  async function removeEngineer(e: Engineer) {
    if (!confirm("Remove this engineer? Their past visit history stays in the log.")) return;
    try { await deactivateEngineer(e); changed(); } catch (err) { toast(message(err)); }
  }

  return (
    <section className="view">
      <div className="row"><div><h2>Customers and engineers</h2><p className="sub">Who you service, their machines, and who services them.</p></div></div>
      <div className="card">
        <div className="row" style={{ marginBottom: 10 }}><h3 style={{ margin: 0 }}>Engineers</h3><button type="button" className="btn small" onClick={() => setEngineer("new")}>Add engineer</button></div>
        {!engineers.length ? <div className="empty">No engineers yet.</div> : (
          <table>
            <thead><tr><th>Name</th><th>Phone</th><th>Login</th><th /></tr></thead>
            <tbody>{engineers.map((e) => (
              <tr key={e.id}>
                <td><b>{e.name}</b></td><td>{e.phone || "—"}</td><td>{e.username || "no login"}</td>
                <td>
                  <button type="button" className="btn small subtle" onClick={() => setEngineer(e)}>Edit</button>{" "}
                  <button type="button" className="icon-btn" onClick={() => removeEngineer(e)} aria-label={`Remove ${e.name}`} title="Remove"><IconX /></button>
                </td>
              </tr>
            ))}</tbody>
          </table>
        )}
      </div>
      <div className="card">
        <div className="row" style={{ marginBottom: 10 }}><h3 style={{ margin: 0 }}>Customers &amp; machines</h3><button type="button" className="btn small" onClick={() => setCustomer("new")}>Add customer</button></div>
        {!customers.length ? <div className="empty">No customers yet.</div> : (
          <table>
            <thead><tr><th>Customer</th><th>Machines</th><th>Assigned engineers</th><th>Next SCH due</th><th /></tr></thead>
            <tbody>{customers.map((c) => (
              <tr key={c.id}>
                <td><b>{c.name}</b><div className="hint">{c.contact_person} {c.phone ? `· ${c.phone}` : ""}</div></td>
                <td style={{ maxWidth: 220 }}>{c.machines.map((m) => `${m.brand || ""} ${m.model}${m.serial_no ? ` (${m.serial_no})` : ""}`.trim()).join(", ") || "—"}</td>
                <td>{c.assigned_engineers.map((id) => engineers.find((e) => e.id === id)?.name).filter(Boolean).join(", ") || "—"}</td>
                <td>{c.next_due_date ? <span className={`stamp ${c.sch_status === "overdue" ? "overdue" : "sch"}`}>{humanDate(c.next_due_date)}</span> : <span className="stamp new">New</span>}</td>
                <td><button type="button" className="btn small subtle" onClick={() => setCustomer(c)}>Edit</button></td>
              </tr>
            ))}</tbody>
          </table>
        )}
      </div>
      {engineer && <EngineerEditor existing={engineer === "new" ? null : engineer} onClose={() => setEngineer(null)} />}
      {customer && <CustomerEditor existing={customer === "new" ? null : customer} onClose={() => setCustomer(null)} />}
    </section>
  );
}

function EngineerEditor({ existing, onClose }: { existing: Engineer | null; onClose: () => void }) {
  const { toast, changed } = useCsrc();
  const [f, setF] = useState({ name: existing?.name ?? "", phone: existing?.phone ?? "", username: existing?.username ?? "", password: "" });
  const [busy, setBusy] = useState(false);
  const bind = (key: keyof typeof f) => ({ value: f[key], onChange: (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [key]: e.target.value }) });

  async function save() {
    if (!f.name.trim()) return toast("Name is required.");
    setBusy(true);
    try {
      await saveEngineer(existing, { name: f.name.trim(), phone: f.phone.trim(), username: f.username.trim(), password: f.password });
      toast("Saved.");
      onClose();
    } catch (e) { toast(message(e)); setBusy(false); }
    changed(); // the engineer row may be saved even when the login step fails
  }

  return (
    <Modal title={existing ? "Edit engineer" : "Add engineer"} onClose={onClose} footer={<>
      <button type="button" className="btn subtle" onClick={onClose}>Cancel</button>
      <button type="button" className="btn" onClick={save} disabled={busy}>Save</button>
    </>}>
      <Field label="Name"><input {...bind("name")} /></Field>
      <Field label="Phone"><input {...bind("phone")} /></Field>
      <div className="note" style={{ margin: "14px 0" }}>Set a username and password if this engineer should be able to log in and view their own schedule.</div>
      <div className="grid2">
        <Field label="Username"><input autoComplete="off" {...bind("username")} /></Field>
        <Field label={existing?.username ? "New password (leave blank to keep)" : "Password"}><input type="password" autoComplete="new-password" {...bind("password")} /></Field>
      </div>
    </Modal>
  );
}

function CustomerEditor({ existing, onClose }: { existing: Customer | null; onClose: () => void }) {
  const { engineers, toast, changed } = useCsrc();
  const [f, setF] = useState<CustomerForm>(() => ({
    name: existing?.name ?? "", address: existing?.address ?? "", contact_person: existing?.contact_person ?? "",
    phone: existing?.phone ?? "", install_date: existing?.install_date ?? null,
    initial_last_visit: existing?.initial_last_visit ?? "", sch_interval_days: existing?.sch_interval_days || 21,
    assigned_engineers: existing?.assigned_engineers ?? [], machines: existing?.machines.map((m) => ({ ...m })) ?? [],
  }));
  const [busy, setBusy] = useState(false);
  const set = (patch: Partial<CustomerForm>) => setF((old) => ({ ...old, ...patch }));
  const machine = (i: number, patch: Partial<Machine>) => set({ machines: f.machines.map((m, j) => (j === i ? { ...m, ...patch } : m)) });

  async function act(fn: () => Promise<void>, done: string) {
    setBusy(true);
    try { await fn(); toast(done); onClose(); } catch (e) { toast(message(e)); setBusy(false); }
    changed();
  }
  function save() {
    if (!f.name.trim()) return toast("Customer name is required.");
    act(() => saveCustomer(existing?.id ?? null, { ...f, name: f.name.trim(), address: f.address.trim(), contact_person: f.contact_person.trim(), phone: f.phone.trim() }), "Saved.");
  }

  return (
    <Modal title={existing ? "Edit customer" : "Add customer"} onClose={onClose} footer={<>
      {existing && <button type="button" className="btn warn ghost" style={{ marginRight: "auto" }} disabled={busy}
        onClick={() => { if (confirm("Delete this customer? Their logged visits remain in the log sheet.")) act(() => deactivateCustomer(existing.id), "Customer removed."); }}>Delete</button>}
      <button type="button" className="btn subtle" onClick={onClose}>Cancel</button>
      <button type="button" className="btn" onClick={save} disabled={busy}>Save</button>
    </>}>
      <Field label="Customer name"><input value={f.name} onChange={(e) => set({ name: e.target.value })} /></Field>
      <div className="grid2">
        <Field label="Contact person"><input value={f.contact_person} onChange={(e) => set({ contact_person: e.target.value })} /></Field>
        <Field label="Phone"><input value={f.phone} onChange={(e) => set({ phone: e.target.value })} /></Field>
      </div>
      <Field label="Address"><input value={f.address} onChange={(e) => set({ address: e.target.value })} /></Field>
      <div className="grid2">
        <Field label="Last SCH visit (seed)">
          <input type="date" value={f.initial_last_visit} onChange={(e) => set({ initial_last_visit: e.target.value })} />
          <div className="hint">Only used for scheduling if the customer has no machines with an install date below.</div>
        </Field>
        <Field label="SCH interval (days)"><input type="number" value={f.sch_interval_days || ""} onChange={(e) => set({ sch_interval_days: Number(e.target.value) })} /></Field>
      </div>
      <Field label="Usually-assigned engineers">
        {engineers.length ? <CheckList options={engineers.map((e) => ({ id: e.id, label: e.name }))} value={f.assigned_engineers} onChange={(v) => set({ assigned_engineers: v as number[] })} />
          : <div className="empty">Add engineers first.</div>}
      </Field>
      <Field label="Machines">
        <div className="hint" style={{ margin: "-2px 0 8px" }}>Each machine&apos;s own install date is what drives its scheduling and dashboard coverage numbers.</div>
        {!f.machines.length && <div className="empty">No machines added.</div>}
        {f.machines.map((m, i) => (
          <div key={m.id ?? `new-${i}`} style={{ marginBottom: 10 }}>
            <div className="grid3">
              <Field label="Brand">
                <select value={m.brand ?? MACHINE_BRANDS[0]} onChange={(e) => machine(i, { brand: e.target.value })}>
                  {m.brand && !MACHINE_BRANDS.includes(m.brand) && <option>{m.brand}</option>}
                  {MACHINE_BRANDS.map((b) => <option key={b}>{b}</option>)}
                </select>
              </Field>
              <Field label="Model"><input value={m.model ?? ""} onChange={(e) => machine(i, { model: e.target.value })} /></Field>
              <Field label="Install date"><input type="date" value={m.install_date ?? ""} onChange={(e) => machine(i, { install_date: e.target.value })} /></Field>
            </div>
            <div className="grid2" style={{ alignItems: "end" }}>
              <Field label="Serial no."><input value={m.serial_no ?? ""} onChange={(e) => machine(i, { serial_no: e.target.value })} /></Field>
              <div className="field" style={{ textAlign: "right" }}>
                <button type="button" className="btn subtle small" onClick={() => set({ machines: f.machines.filter((_, j) => j !== i) })}>✕ Remove machine</button>
              </div>
            </div>
          </div>
        ))}
        <button type="button" className="btn subtle small" onClick={() => set({ machines: [...f.machines, { brand: "Konica Minolta", model: "", serial_no: "", install_date: "" }] })}>+ Add machine</button>
      </Field>
    </Modal>
  );
}
