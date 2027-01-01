"use client";

// What opens in the side panel on the Today page.
import Link from "next/link";
import { useEffect, useState } from "react";
import { hhmm, money, num1, plural, qty } from "@/lib/portal/format";
import type { Call, Cheque, CovGroup, DprCustomer, StockItem } from "@/lib/portal/home";
import { supabaseBrowser } from "@/lib/supabase/client";
import { fmtADShort } from "@/lib/tasks/rules";
import type { PanelSpec } from "./panel";

export type Open = (spec: PanelSpec) => void;

/** DPR statuses in DPR's own order (worst first), their swatch and what they mean. */
export const STATUSES: [string, string, string][] = [
  ["Black", "var(--s-black)", "Cheque late and credit +30"], ["Gray", "var(--s-gray)", "Cheque past its date"],
  ["Blue", "var(--s-blue)", "Past credit + 30 days"], ["Red", "var(--s-red)", "Past credit days"],
  ["Yellow", "var(--s-yellow)", "PDC covers, old bill"], ["Green", "var(--s-green)", "Within terms"],
];
export const INK_OF: Record<string, string> = Object.fromEntries(STATUSES.map(([s, ink]) => [s, ink]));
export const STOCK_INK = { "Order now": "var(--st-now)", "Order soon": "var(--st-soon)" };

const Dot = ({ ink }: { ink: string }) => <i className="dot" style={{ "--i": ink } as React.CSSProperties} />;
const Back = ({ back }: { back?: () => void }) => (back ? <button type="button" className="link" onClick={back}>Back to the list</button> : null);
const OpenApp = ({ href, name }: { href: string; name: string }) => <div className="actions"><Link className="btn" href={href}>Open {name}</Link></div>;
const pickable = (go: () => void) => ({ className: "pick", tabIndex: 0, onClick: go, onKeyDown: (e: React.KeyboardEvent) => { if (e.key === "Enter") { e.preventDefault(); go(); } } });

export function callPanel(open: Open, x: Call) {
  const time = x.from ? hhmm(x.from) + (x.to ? `–${hhmm(x.to)}` : "") : "Not set";
  const done = x.status === "completed";
  open({ key: `call-${x.id}`, title: x.customer, band: "var(--c)", body: (
    <>
      <dl className="facts">
        <dt>Status</dt><dd style={done ? { color: "var(--ok)", fontWeight: 600 } : undefined}>{done ? "Done" : "Booked"}</dd>
        <dt>Visit</dt><dd>{x.type === "SCH" ? "Scheduled visit" : "On call"}</dd>
        <dt>Time</dt><dd>{time}</dd>
        <dt>Engineers</dt><dd>{x.engineers || "No engineer assigned"}</dd>
        {x.problem && <><dt>Problem</dt><dd>{x.problem}</dd></>}
        {x.address && <><dt>Address</dt><dd>{x.address}</dd></>}
        {x.contact && <><dt>Contact</dt><dd>{x.contact}</dd></>}
        {x.phone && <><dt>Phone</dt><dd><a href={`tel:${x.phone.replace(/[^\d+]/g, "")}`}>{x.phone}</a></dd></>}
      </dl>
      <OpenApp href="/csrc" name="CSRC" />
    </>
  ) });
}

function reason(c: DprCustomer) {
  switch (c.status) {
    case "Black": return `${plural(c.overdue_pdc_count, "cheque", "cheques")} past due date, and Rs ${money(c.net_over_credit_30)} past credit + 30 days not covered by PDC.`;
    case "Gray": return `${plural(c.overdue_pdc_count, "cheque", "cheques")} past due date.`;
    case "Blue": return `Rs ${money(c.net_over_credit_30)} past credit + 30 days not covered by PDC.`;
    case "Red": return `Rs ${money(c.net_over_credit)} past credit days not covered by PDC.`;
    case "Yellow": return `PDC covers overdue bills, but the oldest bill is ${c.lbp} days old (credit ${c.credit_days} days).`;
    default: return Number(c.total_due) <= 2500 ? "Dues are Rs 2,500 or less." : "Within credit terms.";
  }
}

export function customerPanel(open: Open, c: DprCustomer, back?: () => void) {
  open({ key: `cust-${c.gl_code}`, title: c.name, band: INK_OF[c.status] ?? "var(--y)", body: (
    <>
      <Back back={back} />
      <p className="why"><Dot ink={INK_OF[c.status] ?? "var(--g)"} /><b>{c.status}.</b> {reason(c)}</p>
      <dl className="facts">
        <dt>Total due</dt><dd>Rs {money(c.total_due)}</dd>
        <dt>PDC held</dt><dd>Rs {money(c.total_pdc)}</dd>
        <dt>Past credit</dt><dd className={Number(c.net_over_credit) > 0 ? "bad" : undefined}>Rs {money(c.net_over_credit)} not covered</dd>
        <dt>Past credit + 30</dt><dd className={Number(c.net_over_credit_30) > 0 ? "bad" : undefined}>Rs {money(c.net_over_credit_30)} not covered</dd>
        <dt>Oldest bill</dt><dd>{c.lbp != null ? `${plural(c.lbp, "day", "days")} old` : "–"}</dd>
        <dt>Credit</dt><dd>{c.credit_days != null ? plural(c.credit_days, "day", "days") : "–"}</dd>
        {!!c.overdue_pdc_count && <><dt>Cheques late</dt><dd className="bad">{c.overdue_pdc_count}</dd></>}
        {c.agent && <><dt>Agent</dt><dd>{c.agent}</dd></>}
        <dt>Code</dt><dd>{c.gl_code}</dd>
      </dl>
      <OpenApp href="/dpr" name="DPR - Print Cell" />
    </>
  ) });
}

/** Loads once from a database function when the panel opens. */
function useRpc<T>(name: string, args: Record<string, unknown>) {
  const [state, setState] = useState<{ data?: T; failed?: boolean }>({});
  const k = name + JSON.stringify(args);
  useEffect(() => {
    let live = true;
    supabaseBrowser().rpc(name, args).then(({ data, error }) => { if (live) setState(error ? { failed: true } : { data: data as T }); });
    return () => { live = false; };
    // `args` is described by `k`.
  }, [k]); // eslint-disable-line react-hooks/exhaustive-deps
  return state;
}
const Failed = () => <p className="msg error">Couldn’t load this. Check your connection and try again.</p>;

function StatusList({ status, open }: { status: string; open: Open }) {
  const { data: list, failed } = useRpc<DprCustomer[]>("portal_dpr_customers", { p_status: status, p_query: null });
  if (failed) return <Failed />;
  if (!list) return <p className="loading">Loading customers…</p>;
  const total = list.reduce((s, c) => s + Number(c.total_due || 0), 0);
  return (
    <>
      <p className="why"><Dot ink={INK_OF[status]} />{STATUSES.find((s) => s[0] === status)![2]}. Largest dues first.</p>
      {list.length ? (
        <table>
          <thead><tr><th>Customer</th><th className="n">Due (Rs)</th><th className="n hide-sm">Oldest bill</th></tr></thead>
          <tbody>
            {list.map((c) => (
              <tr key={c.gl_code} {...pickable(() => customerPanel(open, c, () => statusPanel(open, status)))}>
                <td>{c.name}{c.agent && <span className="muted" style={{ display: "block", fontSize: 13 }}>{c.agent}</span>}</td>
                <td className="n">{money(c.total_due)}</td>
                <td className="n hide-sm">{c.lbp != null ? plural(c.lbp, "day", "days") : "–"}</td>
              </tr>
            ))}
          </tbody>
          <tfoot><tr className="tot"><td>{plural(list.length, "customer", "customers")}</td><td className="n">{money(total)}</td><td className="hide-sm" /></tr></tfoot>
        </table>
      ) : <p className="empty-note">No customers in this status.</p>}
      <OpenApp href="/dpr" name="DPR - Print Cell" />
    </>
  );
}
export const statusPanel = (open: Open, status: string) =>
  open({ key: `status-${status}`, title: `${status} customers`, band: INK_OF[status], body: <StatusList status={status} open={open} /> });

export type ChequeKind = "overdue" | "today" | "tomorrow";
function ChequeList({ kind }: { kind: ChequeKind }) {
  const { data: list, failed } = useRpc<Cheque[]>("portal_dpr_cheques", { p_when: kind });
  if (failed) return <Failed />;
  if (!list) return <p className="loading">Loading cheques…</p>;
  return <ChequeTable list={list} />;
}
function ChequeTable({ list, href = "/dpr", name = "DPR - Print Cell" }: { list: Cheque[]; href?: string; name?: string }) {
  if (!list.length) return <p className="empty-note">No cheques here.</p>;
  return (
    <>
      <table>
        <thead><tr><th>Customer</th><th className="hide-sm">Cheque</th><th>Date</th><th className="n">Amount (Rs)</th></tr></thead>
        <tbody>
          {list.map((c, i) => (
            <tr key={i}><td>{c.customer}</td><td className="hide-sm">{c.cheque_no || "–"}</td><td>{c.cheque_date ? fmtADShort(c.cheque_date, false) : "–"}</td><td className="n">{money(c.amount)}</td></tr>
          ))}
        </tbody>
        <tfoot><tr className="tot"><td>{plural(list.length, "cheque", "cheques")}</td><td className="hide-sm" /><td /><td className="n">{money(list.reduce((s, c) => s + Number(c.amount || 0), 0))}</td></tr></tfoot>
      </table>
      <OpenApp href={href} name={name} />
    </>
  );
}
export const chequePanel = (open: Open, kind: ChequeKind) =>
  open({ key: `cheques-${kind}`, title: { overdue: "Overdue cheques", today: "Cheques due today", tomorrow: "Cheques due tomorrow" }[kind], band: "var(--y)", body: <ChequeList kind={kind} /> });

/** Biz Print's cheques are already on the home screen, so the panel just lists them. */
export const bizChequePanel = (open: Open, kind: ChequeKind, list: Cheque[]) =>
  open({ key: `biz-cheques-${kind}`, title: `Biz Print: ${{ overdue: "overdue cheques", today: "cheques due today", tomorrow: "cheques due tomorrow" }[kind]}`, band: "var(--y)", body: <ChequeTable list={list} href="/dpr_biz" name="DPR - Biz Print" /> });

export function costCentrePanel(open: Open, g: CovGroup, back?: () => void) {
  const rows = [...g.rows].sort((a, b) => b.excess - a.excess);
  const max = Math.max(1, ...rows.map((r) => Math.max(Number(r.issued), Number(r.expected))));
  const pct = (n: number) => `${(Number(n) / max * 100).toFixed(1)}%`;
  open({ key: `cc-${g.name}`, title: g.name, band: "var(--g)", body: (
    <>
      <Back back={back} />
      <p className="why">Toner sent compared with what the machines’ readings say they used.</p>
      <div className="legend"><span><i style={{ background: "var(--g)", opacity: 0.55 }} />Used</span><span><i style={{ border: "2px solid var(--bad)" }} />Sent</span></div>
      <div className="bars">
        {rows.map((r) => (
          <div className="b" key={r.part}>
            <span>{r.part}</span>
            <span className="track" title={`${r.part}: ${r.issued} sent, ${num1(r.expected)} used`}>
              <i className="used" style={{ width: pct(r.expected) }} /><i className="sent" style={{ width: pct(r.issued) }} />
            </span>
            <span className={r.status === "RED" ? "tag bad" : undefined} style={{ textAlign: "right" }}>+{num1(r.excess)}</span>
          </div>
        ))}
      </div>
      <table>
        <thead><tr><th>Part</th><th className="n">Sent</th><th className="n">Used</th><th className="n">Over</th></tr></thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.part}>
              <td>{r.part}{r.status !== "RED" && <span className="muted"> (watch)</span>}</td><td className="n">{num1(r.issued)}</td><td className="n">{num1(r.expected)}</td>
              <td className="n">{r.status === "RED" ? <b style={{ color: "var(--bad)" }}>+{num1(r.excess)}</b> : `+${num1(r.excess)}`}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <OpenApp href="/coverage" name="Coverage" />
    </>
  ) });
}

export function watchPanel(open: Open, list: CovGroup[]) {
  open({ key: "watch", title: "To watch", band: "var(--g)", body: (
    <>
      <p className="why">Cost centres close to the limit: sent a little more than usage explains, but within the allowance.</p>
      <table>
        <thead><tr><th>Cost centre</th><th className="n">Parts</th></tr></thead>
        <tbody>
          {list.map((g) => <tr key={g.name} {...pickable(() => costCentrePanel(open, g, () => watchPanel(open, list)))}><td>{g.name}</td><td className="n">{g.rows.length}</td></tr>)}
        </tbody>
      </table>
    </>
  ) });
}

export function stockPanel(open: Open, x: StockItem) {
  const late = x.months_late > 0;
  const whenText = late ? `The order-by month has passed: ${x.order_by}.` : `${x.order_by ? `Order by ${x.order_by}` : ""}${x.need ? `, needed in ${x.need}` : ""}.`;
  open({ key: `stock-${x.code}`, title: x.name, band: "var(--o)", body: (
    <>
      <p className="why"><Dot ink={STOCK_INK[x.status]} /><b>{x.status}.</b> {whenText}</p>
      <dl className="facts">
        <dt>In stock</dt><dd className={Number(x.stock) < 0 ? "bad" : undefined}>{qty(x.stock, x.unit)}</dd>
        <dt>Suggested order</dt><dd>{x.qty ? qty(x.qty, x.unit) : "–"}</dd>
        <dt>Order by</dt><dd className={late ? "bad" : undefined}>{x.order_by || "–"}{late && `, ${plural(x.months_late, "month", "months")} late`}</dd>
        <dt>Needed in</dt><dd>{x.need || "–"}</dd>
        <dt>Group</dt><dd>{x.group}{x.sub ? ` / ${x.sub}` : ""}</dd>
        <dt>Code</dt><dd>{x.code}</dd>
      </dl>
      <OpenApp href="/stock" name="Stock" />
    </>
  ) });
}
