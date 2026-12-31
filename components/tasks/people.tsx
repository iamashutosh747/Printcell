"use client";

import { useRef, useState } from "react";
import { api, type Person } from "@/lib/tasks/data";
import { useTasks } from "./context";

const DOMAIN = "staff.tasks.local";
const userFrom = (name: string) => (name.trim().toLowerCase().split(/\s+/)[0] || "").replace(/[^a-z0-9._-]/g, "");

export function People() {
  const { me, people, tasks, act, openPanel } = useTasks();
  const activeTasks = (p: Person) => tasks.filter((t) => t.active && t.maker_ids.includes(p.id)).length;
  return (
    <>
      <header className="bar">
        <div><h1>People</h1><p className="lede">Each person has a Tasks account.</p></div>
        <button type="button" className="btn" onClick={() => openPanel("Add person", (close) => <AddPerson close={close} />)}>Add person</button>
      </header>
      <div className="sheet table-wrap">
        <table>
          <thead>
            <tr><th>Name</th><th>Username</th><th className="hide-sm">Role</th><th className="hide-sm">Active tasks</th><th>PDF export</th><th><span className="sr-only">Actions</span></th></tr>
          </thead>
          <tbody>
            {people.map((p) => (
              <tr key={p.id} className={p.active ? undefined : "off"}>
                <td><b>{p.full_name}</b>{p.id === me.id && <span className="muted"> (you)</span>}{!p.active && <span className="muted"> · turned off</span>}</td>
                <td>{p.username}</td>
                <td className="hide-sm">{p.role === "admin" ? "Admin" : "Maker"}</td>
                <td className="hide-sm">{activeTasks(p)}</td>
                <td>
                  {p.role === "admin" ? <span className="muted">Always</span> : (
                    <label className="check">
                      <input type="checkbox" checked={p.can_export}
                        onChange={(e) => { const on = e.target.checked; act(() => api.updatePerson(p.id, { can_export: on }), on ? "PDF export allowed." : "PDF export turned off."); }} />
                      <span className="sr-only">Can export PDF:</span> {p.can_export ? "Allowed" : "Off"}
                    </label>
                  )}
                </td>
                <td className="row-actions">
                  <button type="button" className="btn sm quiet" onClick={() => openPanel(`New password for ${p.full_name}`, (close) => <Password p={p} close={close} />)}>New password</button>
                  {p.id !== me.id && (
                    <button type="button" className={`btn sm ${p.active ? "danger-quiet" : "quiet"}`}
                      onClick={() => act(() => api.updatePerson(p.id, { active: !p.active }), p.active ? `${p.full_name} can't sign in now.` : `${p.full_name} can sign in again.`,
                        () => act(() => api.updatePerson(p.id, { active: p.active }), "Put back."))}>
                      {p.active ? "Turn off login" : "Turn on login"}
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

function AddPerson({ close }: { close: () => void }) {
  const { act } = useTasks();
  const [f, setF] = useState({ name: "", user: "", pass: "", role: "maker" });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const userTouched = useRef(false);
  return (
    <form className="stack" noValidate onSubmit={async (e) => {
      e.preventDefault();
      const name = f.name.trim(), user = f.user.trim();
      const problem = !name ? "Add their full name."
        : !/^[a-z0-9._-]{2,30}$/.test(user) ? "Use 2–30 lowercase letters, numbers, dot, dash or underscore for the username."
        : f.pass.length < 8 ? "The starting password needs at least 8 characters." : "";
      if (problem) { setError(problem); return; }
      setBusy(true);
      const ok = await act(() => api.manage({ action: "create", full_name: name, username: user, password: f.pass, role: f.role, email: `${user}@${DOMAIN}` }),
        `${name} is on the task list as “${user}”.`);
      if (ok) close(); else setBusy(false);
    }}>
      <label className="field"><span className="flabel">Full name</span>
        <input autoFocus autoComplete="off" value={f.name}
          onChange={(e) => setF({ ...f, name: e.target.value, user: userTouched.current ? f.user : userFrom(e.target.value) })} />
      </label>
      <label className="field"><span className="flabel">Username <span className="hint">· lowercase, no spaces</span></span>
        <input autoCapitalize="none" spellCheck={false} value={f.user} onChange={(e) => { userTouched.current = true; setF({ ...f, user: e.target.value.toLowerCase() }); }} />
      </label>
      <label className="field"><span className="flabel">Starting password <span className="hint">· at least 8 characters</span></span>
        <input autoComplete="off" value={f.pass} onChange={(e) => setF({ ...f, pass: e.target.value })} />
      </label>
      <label className="field"><span className="flabel">Role</span>
        <select value={f.role} onChange={(e) => setF({ ...f, role: e.target.value })}>
          <option value="maker">Maker: sees and finishes tasks</option>
          <option value="admin">Admin: also approves and edits tasks</option>
        </select>
      </label>
      {error && <p className="err" role="alert">{error}</p>}
      <div className="form-actions">
        <button type="button" className="btn quiet" onClick={close}>Cancel</button>
        <button className="btn" disabled={busy}>Add person</button>
      </div>
    </form>
  );
}

function Password({ p, close }: { p: Person; close: () => void }) {
  const { act } = useTasks();
  const [pass, setPass] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <form className="stack" onSubmit={async (e) => {
      e.preventDefault();
      if (pass.length < 8) { setError("Use at least 8 characters."); return; }
      setBusy(true);
      const ok = await act(() => api.manage({ action: "set-password", id: p.id, password: pass }), `Password changed for ${p.full_name}.`);
      if (ok) close(); else setBusy(false);
    }}>
      <label className="field"><span className="flabel">New password <span className="hint">· at least 8 characters</span></span>
        <input autoFocus autoComplete="off" value={pass} onChange={(e) => setPass(e.target.value)} />
      </label>
      <p className="muted">Share it with them privately.</p>
      {error && <p className="err" role="alert">{error}</p>}
      <div className="form-actions">
        <button type="button" className="btn quiet" onClick={close}>Cancel</button>
        <button className="btn" disabled={busy}>Set password</button>
      </div>
    </form>
  );
}
