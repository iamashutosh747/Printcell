"use client";

// Portal admins: who can sign in, and which apps each person can open. Saved by the portal-admin function.
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { when } from "@/lib/portal/format";
import { supabaseBrowser } from "@/lib/supabase/client";
import { Panel, Toast, usePanel, useToast } from "./panel";
import { Unassigned } from "./unassigned";

type Account = { id: string; username: string; full_name: string; role: string; active: boolean };
type User = {
  id: string; username: string; full_name: string; is_admin: boolean; active: boolean; password_set: boolean; last_sign_in: string | null;
  csrc_user_id: string | null; task_user_id: string | null; coverage_user: string | null; coverage_access: boolean;
  dpr_biz_role: "full" | "pdc" | null;
  dpr_role: "full" | "pdc" | "agent" | null; dpr_agent_name: string | null; dpr_can_export: boolean;
  stock_role: "stock" | "view" | "full" | null; tbo_role: string | null;
  staff_type: "management" | "sales" | "engineer" | null;
};
type Roster = { users: User[]; task_accounts: Account[]; csrc_accounts: Account[]; coverage_accounts: { username: string; active: boolean }[]; dpr_agents: string[] };

const DPR_LABEL = { full: "Full report", pdc: "PDC cheques only", agent: "Agent" };
const TYPE_LABEL = { management: "Management", sales: "Sales", engineer: "Engineer" };
const STOCK_LABEL = { stock: "stock and reorder only", view: "all reports, view only", full: "full access" };

async function callAdmin<T>(body: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabaseBrowser().functions.invoke("portal-admin", { body });
  if (error) {
    const reply = await error.context?.json?.().catch(() => null);
    throw new Error(reply?.error ?? "Can't reach the server. Check your connection and try again.");
  }
  return data as T;
}

const dot = (ink: string) => <i className="dot" style={{ "--i": ink } as React.CSSProperties} />;

function Access({ u, roster }: { u: User; roster: Roster }) {
  const account = (list: Account[], id: string | null) => {
    const a = list.find((x) => x.id === id);
    return a ? `${a.username}, ${a.role}${a.active ? "" : ", inactive"}` : null;
  };
  const covLinked = u.coverage_user && roster.coverage_accounts.find((x) => x.username === u.coverage_user)?.active !== false;
  const apps: [string, string, string | null][] = [
    ["var(--m)", "Tasks", account(roster.task_accounts, u.task_user_id)],
    ["var(--c)", "CSRC", account(roster.csrc_accounts, u.csrc_user_id)],
    ["var(--y)", "DPR - Print Cell", u.dpr_role ? (u.dpr_role === "agent" ? `agent ${u.dpr_agent_name}` : DPR_LABEL[u.dpr_role].toLowerCase()) + (u.dpr_can_export ? ", export" : "") : null],
    ["var(--o)", "DPR - Biz Print", u.staff_type === "sales" && !u.is_admin ? null : u.is_admin ? "full report" : u.dpr_biz_role ? DPR_LABEL[u.dpr_biz_role].toLowerCase() : null],
    ["var(--g)", "Coverage", u.coverage_access || covLinked ? "can open" : null],
    ["var(--o)", "Stock", u.stock_role ? STOCK_LABEL[u.stock_role] : null],
    ["var(--v)", "Digital TBO", u.tbo_role],
  ];
  const have = apps.filter(([, , text]) => text);
  return have.length
    ? <>{have.map(([ink, name, text]) => <span key={name} style={{ display: "block", fontSize: 14 }}>{dot(ink)}{name} <span className="muted">{text}</span></span>)}</>
    : <span className="muted">No apps</span>;
}

function Editor({ u, roster, self, onSaved, close }: { u: User | null; roster: Roster; self: boolean; onSaved: (saved: { full_name: string; password_set: boolean }) => void; close: () => void }) {
  const [f, setF] = useState(() => ({
    full_name: u?.full_name ?? "", username: u?.username ?? "", password: "", active: u ? u.active : true, is_admin: u?.is_admin ?? false,
    task_user_id: u?.task_user_id ?? "", csrc_user_id: u?.csrc_user_id ?? "", coverage: u?.coverage_access ? "yes" : "",
    staff_type: u?.staff_type ?? "", stock_role: u?.stock_role ?? "", tbo_role: u?.tbo_role ?? "", dpr_role: u?.dpr_role ?? "", dpr_biz_role: u?.dpr_biz_role ?? "", dpr_agent_name: u?.dpr_agent_name ?? "", dpr_can_export: !!u?.dpr_can_export,
  }));
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const set = (patch: Partial<typeof f>) => setF((old) => ({ ...old, ...patch }));

  async function save(e: React.FormEvent) {
    e.preventDefault();
    const full_name = f.full_name.trim(), username = f.username.trim().toLowerCase();
    const problem = !full_name ? "Add their full name."
      : !/^[a-z0-9._-]{2,32}$/.test(username) ? "Usernames use 2 to 32 lowercase letters, numbers, dots or dashes."
      : f.password && f.password.length < 8 ? "Passwords need at least 8 characters."
      : f.dpr_role === "agent" && !f.dpr_agent_name ? "Pick the agent whose customers they see." : "";
    if (problem) return setError(problem);
    setBusy(true); setError("");
    try {
      const { user } = await callAdmin<{ user: { full_name: string; password_set: boolean } }>({ action: "save", user: {
        id: u?.id, full_name, username, password: f.password || undefined, active: f.active, is_admin: f.is_admin,
        staff_type: f.staff_type || null,
        csrc_user_id: f.csrc_user_id || null, task_user_id: f.task_user_id || null, coverage_access: f.coverage === "yes",
        stock_role: f.stock_role || null, tbo_role: f.tbo_role || null,
        dpr_biz_role: f.dpr_biz_role || null,
        dpr_role: f.dpr_role || null, dpr_agent_name: f.dpr_agent_name || null, dpr_can_export: f.dpr_can_export,
      } });
      onSaved(user);
    } catch (ex) { setError((ex as Error).message); setBusy(false); }
  }

  // "new:<role>" asks the server to create an account for this person, so nobody needs one made beforehand.
  function accounts(list: Account[], linked: "task_user_id" | "csrc_user_id", newRoles: string[]) {
    const taken = new Set(roster.users.filter((x) => x.id !== u?.id && x[linked]).map((x) => x[linked]));
    return (
      <>
        <option value="">No access</option>
        {newRoles.map((r) => <option key={r} value={`new:${r}`}>Create new account: {r}</option>)}
        {list.map((a) => (
          <option key={a.id} value={a.id} disabled={taken.has(a.id)}>
            {a.full_name} ({a.username}, {a.role}){a.active ? "" : " – inactive"}{taken.has(a.id) ? " – linked to someone else" : ""}
          </option>
        ))}
      </>
    );
  }
  const select = (id: string, label: React.ReactNode, key: keyof typeof f, options: React.ReactNode) => (
    <div><label htmlFor={id}>{label}</label><select id={id} value={f[key] as string} onChange={(e) => set({ [key]: e.target.value })}>{options}</select></div>
  );
  const opts = (list: [string, string][]) => list.map(([v, l]) => <option key={v} value={v}>{l}</option>);

  return (
    <form className="edit" noValidate onSubmit={save}>
      <div className="grid">
        <div><label htmlFor="e-name">Full name</label><input id="e-name" value={f.full_name} onChange={(e) => set({ full_name: e.target.value })} /></div>
        <div><label htmlFor="e-user">Username</label>
          <input id="e-user" autoCapitalize="none" spellCheck={false} value={f.username} onChange={(e) => set({ username: e.target.value })} />
          <p className="hint">Lowercase letters, numbers, dots or dashes. They type this to sign in.</p></div>
        <div><label htmlFor="e-pass">{u ? "New password" : "Password"}</label>
          <input id="e-pass" type="password" autoComplete="new-password" maxLength={72} value={f.password} onChange={(e) => set({ password: e.target.value })} />
          <p className="hint">{u ? (u.password_set ? "Leave blank to keep their current password." : "They can't sign in until you set one.") : "At least 8 characters. Leave blank to set it later."}</p></div>
        <div>{select("e-type", "Staff type", "staff_type", opts([["", "Not set"], ...Object.entries(TYPE_LABEL)]))}
          <p className="hint">Sales get DPR only as “One agent’s customers”. Coverage opens only for Management and portal admins.</p></div>
        <div className="checks">
          <label className="check"><input type="checkbox" checked={f.active} disabled={self} onChange={(e) => set({ active: e.target.checked })} /> Can sign in</label>
          <label className="check"><input type="checkbox" checked={f.is_admin} disabled={self} onChange={(e) => set({ is_admin: e.target.checked })} /> Portal admin (manages people)</label>
        </div>
      </div>
      <h3>Apps</h3>
      <div className="grid">
        {select("e-tasks", <>{dot("var(--m)")}Tasks account</>, "task_user_id", accounts(roster.task_accounts, "task_user_id", ["maker", "admin"]))}
        {select("e-csrc", <>{dot("var(--c)")}CSRC account</>, "csrc_user_id", accounts(roster.csrc_accounts, "csrc_user_id", ["engineer", "manager"]))}
        {select("e-dpr", <>{dot("var(--y)")}DPR - Print Cell</>, "dpr_role", opts([["", "No access"], ["full", "Full report"], ["pdc", "PDC cheques only"], ["agent", "One agent's customers"]]))}
        {f.dpr_role === "agent" && select("e-agent", "Agent", "dpr_agent_name", opts([["", "Pick an agent"], ...roster.dpr_agents.map((n) => [n, n] as [string, string])]))}
        {f.dpr_role && <div className="checks"><label className="check"><input type="checkbox" checked={f.dpr_can_export} onChange={(e) => set({ dpr_can_export: e.target.checked })} /> Can export DPR lists to PDF</label></div>}
        <div>{select("e-dprbiz", <>{dot("var(--o)")}DPR - Biz Print</>, "dpr_biz_role", opts([["", "No access"], ["full", "Full report"], ["pdc", "PDC cheques only"]]))}
          {(f.is_admin || f.staff_type === "sales") && <p className="hint">{f.is_admin ? "Portal admins always have the full report." : "Sales can’t open DPR - Biz Print."}</p>}</div>
        {select("e-coverage", <>{dot("var(--g)")}Coverage</>, "coverage", opts([["", "No access"], ["yes", "Can open Coverage"]]))}
        {select("e-stock", <>{dot("var(--o)")}Stock</>, "stock_role", opts([["", "No access"], ["stock", "Stock and reorder only"], ["view", "All reports, view only"], ["full", "Full: reports, imports and settings"]]))}
        {select("e-tbo", <>{dot("var(--v)")}Digital TBO</>, "tbo_role", opts([["", "No access"], ["viewer", "Viewer"], ["editor", "Editor"], ["admin", "Admin"]]))}
      </div>
      <div className="actions">
        <button className="btn" disabled={busy}>Save</button>
        <button className="btn quiet" type="button" onClick={close}>Cancel</button>
      </div>
      <p className="msg error" role="alert">{error}</p>
    </form>
  );
}

export function People({ myId }: { myId: string }) {
  const [roster, setRoster] = useState<Roster | null>(null);
  const [error, setError] = useState("");
  const [q, setQ] = useState("");
  const { panel, open, close } = usePanel();
  const { toast, show, hide } = useToast();
  const router = useRouter();

  const load = useCallback(async () => {
    try { setRoster(await callAdmin<Roster>({ action: "list" })); setError(""); }
    catch (e) { setError((e as Error).message); }
  }, []);
  useEffect(() => { load(); }, [load]);

  const edit = (u: User | null) => open({
    key: u?.id ?? "new", title: u ? `Edit ${u.full_name}` : "Add person", band: "var(--k)",
    body: <Editor u={u} roster={roster!} self={u?.id === myId} close={close} onSaved={async (saved) => {
      close();
      show(`Saved ${saved.full_name}.${saved.password_set ? "" : " Set a password before they can sign in."}`);
      await load();
      if (u?.id === myId) router.refresh(); // your own apps may have changed
    }} />,
  });

  const needle = q.trim().toLowerCase();
  const rows = roster?.users.filter((u) => !needle || `${u.full_name} ${u.username}`.toLowerCase().includes(needle)) ?? [];

  return (
    <main className="portal page">
      <Link className="back-link" href="/settings">Settings</Link>
      <header className="bar">
        <h1>People</h1>
        <input className="filter" type="search" placeholder="Find a person" aria-label="Find a person" value={q} onChange={(e) => setQ(e.target.value)} />
        <button type="button" className="btn" disabled={!roster} onClick={() => edit(null)}>Add person</button>
      </header>
      <section className="sheet flush" style={{ "--band": "var(--k)" } as React.CSSProperties}>
        <div className="tbl-wrap">
          {!roster ? !error && <p className="empty">Loading people…</p> : rows.length ? (
            <table>
              <thead><tr><th>Person</th><th>Apps</th><th className="hide-sm">Last sign-in</th><th>Status</th></tr></thead>
              <tbody>
                {rows.map((u) => (
                  <tr key={u.id} className="pick" tabIndex={0} onClick={() => edit(u)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); edit(u); } }}>
                    <td><strong>{u.full_name}</strong>{u.is_admin ? " · Admin" : ""}<span className="sub">{u.username}{u.staff_type ? ` · ${TYPE_LABEL[u.staff_type]}` : ""}</span></td>
                    <td><Access u={u} roster={roster} /></td>
                    <td className="hide-sm">{u.last_sign_in ? when(u.last_sign_in) : <span className="muted">Never</span>}</td>
                    <td>{!u.active ? <span className="state">Can’t sign in</span> : !u.password_set ? <span className="state warn">Needs a password</span> : <span className="state on">Active</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : <p className="empty">Nobody matches “{needle}”.</p>}
        </div>
      </section>
      <Unassigned />
      {error && <p className="msg error" role="status">{error}</p>}
      <Panel panel={panel} close={close} />
      <Toast toast={toast} hide={hide} />
    </main>
  );
}
