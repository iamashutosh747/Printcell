"use client";
import { useMemo, useState, useTransition } from "react";
import { savePfi, type SavePayload } from "@/app/(portal)/stock/pipeline/pfi/[id]/actions";
import { lotBalance, round, type LineMatch } from "@/lib/stock/pfi-match";

export type ReviewProduct = { product_code: string; product_name: string; unit: string | null; group_name: string; lead: number | null };
export type ReviewLine = {
  id: string; line_no: number; item_code: string | null; description: string;
  qty: number; unit: string | null; unit_price: number | null; match: LineMatch;
};
type Lot = { month: number; qty: number };
export type NewItem = { product_code: string; product_name: string; unit: string; group_name: string; lead_time_months: number | null };
// total: the line in our stock unit. item: a new stock item made from this line, saved with the PFI.
type LineState = { product: string; total: number; skip: boolean; lots: Lot[]; touched: boolean; item: NewItem | null; editing: boolean };

const fmt = (n: number) => n.toLocaleString("en-IN", { maximumFractionDigits: 3 });
const unitKey = (u: string | null) => (u ?? "").toLowerCase().replace(/[^a-z]/g, "").replace(/s$/, "");
const label = (p: ReviewProduct) => `${p.product_code} · ${p.product_name}`;
const HOW: Record<LineMatch["how"], { text: string; cls: string }> = {
  remembered: { text: "Linked last time", cls: "ok" },
  code: { text: "Same item code", cls: "ok" },
  name: { text: "Best name match: check it", cls: "warn" },
  none: { text: "Not matched: choose a product", cls: "bad" },
};

/** Splits a total into n parts: whole numbers when the total is whole, the remainder on the last part. */
export function splitEvenly(total: number, n: number): number[] {
  const whole = Number.isInteger(total);
  const part = whole ? Math.floor(total / n) : round(Math.floor((total / n) * 100) / 100);
  const parts = Array<number>(n).fill(part);
  parts[n - 1] = round(total - part * (n - 1));
  return parts.filter((p) => p > 0);
}

export default function PfiReview({ invoice, lines, products, months, now, defaultLead, nextCode, groups }: {
  invoice: { id: string; supplier_name: string; invoice_no: string; invoice_date: string | null; currency: string | null; printed_total_qty: number | null };
  lines: ReviewLine[];
  products: ReviewProduct[];
  months: { value: number; label: string }[];
  now: number;
  defaultLead: number;
  nextCode: number | null; // the next free numeric product code, offered for new items
  groups: string[];
}) {
  const known = useMemo(() => new Map(products.map((p) => [p.product_code, p])), [products]);
  // When a line's goods should arrive: now + the product's lead time (a new item's own, else the default).
  const arrival = (code: string, item?: NewItem | null) =>
    now + Math.max(0, Math.round(item ? (item.lead_time_months ?? defaultLead) : (known.get(code)?.lead ?? defaultLead)));
  const autoLots = (code: string, total: number, item?: NewItem | null): Lot[] => [{ month: arrival(code, item), qty: round(total) }];

  const [supplier, setSupplier] = useState(invoice.supplier_name);
  const [invoiceNo, setInvoiceNo] = useState(invoice.invoice_no);
  const [status, setStatus] = useState<"ordered" | "shipped">("ordered");
  const [remember, setRemember] = useState(true);
  const [error, setError] = useState("");
  const [saving, start] = useTransition();
  const [state, setState] = useState<LineState[]>(() => lines.map((l) => {
    const code = l.match.product_code ?? "";
    const total = round(Math.round(l.qty * l.match.factor * 1000) / 1000);
    return { product: code, total, skip: false, touched: false, item: null, editing: false,
      lots: code ? autoLots(code, total) : [{ month: now + defaultLead, qty: total }] };
  }));
  // Our products plus the new items made on this page.
  const byCode = useMemo(() => {
    const m = new Map(known);
    for (const s of state) if (s.item && !s.skip) m.set(s.item.product_code, { ...s.item, lead: s.item.lead_time_months });
    return m;
  }, [known, state]);
  const units = useMemo(() => [...new Set(products.map((p) => p.unit).filter(Boolean))].sort() as string[], [products]);

  /** A code for a new item: the next free number, skipping codes already taken on this page. */
  function suggestCode(): string {
    if (nextCode === null) return "";
    let n = nextCode;
    while (byCode.has(String(n))) n++;
    return String(n);
  }
  function startNewItem(i: number) {
    const l = lines[i];
    const item: NewItem = state[i].item ?? {
      product_code: suggestCode(), product_name: l.description.slice(0, 120), unit: (l.unit ?? "").toUpperCase(),
      group_name: (l.match.candidates[0] && byCode.get(l.match.candidates[0].product_code)?.group_name) || "", lead_time_months: null,
    };
    update(i, { item, editing: true });
  }
  function itemProblem(it: NewItem, i: number): string | null {
    const code = it.product_code.trim();
    if (!code) return "give it a product code";
    if (known.has(code)) return `code ${code} is already ${known.get(code)!.product_name}`;
    if (state.some((s, k) => k !== i && !s.skip && s.item?.product_code.trim() === code)) return `code ${code} is used for two new items`;
    if (!it.product_name.trim()) return "give it a name";
    if (!it.unit.trim()) return "give it a unit";
    return null;
  }

  function update(i: number, patch: Partial<LineState>) {
    setState((s) => s.map((x, k) => {
      if (k !== i) return x;
      const next = { ...x, ...patch };
      if (patch.item !== undefined || patch.editing !== undefined) next.product = next.editing && next.item ? next.item.product_code.trim() : next.product;
      // Until someone edits the lots by hand, keep one lot that follows the product's lead time and the total.
      if (!next.touched && (patch.product !== undefined || patch.total !== undefined || patch.item !== undefined || patch.editing !== undefined)) {
        next.lots = autoLots(next.product, next.total, next.editing ? next.item : null);
      }
      return next;
    }));
  }
  const setLots = (i: number, lots: Lot[]) => update(i, { lots, touched: true });

  function copySplitToAll(i: number) {
    const src = state[i];
    const total = src.lots.reduce((n, l) => n + l.qty, 0);
    if (!(total > 0)) return;
    setState((s) => s.map((x, k) => {
      if (k === i || x.skip) return x;
      const want = round(x.total);
      const lots = src.lots.map((l) => ({ month: l.month, qty: round(Math.floor((want * l.qty) / total * 1000) / 1000) }));
      lots[lots.length - 1].qty = round(want - lots.slice(0, -1).reduce((n, l) => n + l.qty, 0));
      return { ...x, lots: lots.filter((l) => l.qty > 0), touched: true };
    }));
  }

  const problems = state.flatMap((s, i) => {
    if (s.skip) return [];
    const n = `Line ${lines[i].line_no}`;
    if (s.editing && s.item) { const e = itemProblem(s.item, i); if (e) return [`${n}: new item, ${e}`]; }
    if (!byCode.has(s.product)) return [`${n}: choose a product or create a new item`];
    if (!(s.total > 0)) return [`${n}: quantity in our unit must be above 0`];
    if (s.lots.some((l) => !(l.qty > 0))) return [`${n}: a lot has no quantity`];
    const diff = lotBalance(s.total, s.lots);
    return diff ? [`${n}: lots ${diff > 0 ? "short by" : "over by"} ${fmt(Math.abs(diff))}`] : [];
  });
  const used = state.filter((s) => !s.skip).length;

  // Does the PFI add up? Compare the lines with the total printed on it.
  const pfiUnits = [...new Set(lines.map((l) => (l.unit ?? "").toUpperCase()))];
  const lineSum = round(lines.reduce((n, l) => n + l.qty, 0));
  const printed = invoice.printed_total_qty;

  function save() {
    setError("");
    const payload: SavePayload = {
      invoiceId: invoice.id, supplier_name: supplier, invoice_no: invoiceNo, status, remember,
      lines: state.map((s, i) => ({ id: lines[i].id, skip: s.skip, product_code: s.skip ? null : s.product, total: s.total, lots: s.skip ? [] : s.lots,
        new_item: !s.skip && s.editing && s.item ? { ...s.item, product_code: s.item.product_code.trim(), product_name: s.item.product_name.trim(), unit: s.item.unit.trim().toUpperCase() } : null })),
    };
    start(async () => {
      const res = await savePfi(payload);
      if (res?.error) setError(res.error);
    });
  }

  return (
    <>
      <section className="panel band form">
        <label style={{ flex: "1 1 260px" }}>Supplier<input value={supplier} onChange={(e) => setSupplier(e.target.value)} /></label>
        <label>PFI number<input value={invoiceNo} onChange={(e) => setInvoiceNo(e.target.value)} style={{ width: 170 }} /></label>
        <div className="pfi-meta small">
          {invoice.invoice_date && <span>Dated {invoice.invoice_date}</span>}
          {invoice.currency && <span>{invoice.currency}</span>}
          <span>{lines.length} line{lines.length === 1 ? "" : "s"}</span>
        </div>
      </section>

      <div className={`pfi-check small ${printed !== null && round(printed) !== lineSum ? "bad" : "ok"}`}>
        {printed === null
          ? <>The PFI prints no total quantity. Its lines add up to <strong>{fmt(lineSum)}</strong>{pfiUnits.length === 1 && pfiUnits[0] ? ` ${pfiUnits[0]}` : ""}{pfiUnits.length > 1 ? " (mixed units)" : ""}.</>
          : round(printed) === lineSum
            ? <>Total quantity checks out: the lines add up to <strong>{fmt(lineSum)}</strong>, the same as the total printed on the PFI.</>
            : <>Total quantity does not match: the lines add up to <strong>{fmt(lineSum)}</strong> but the PFI prints <strong>{fmt(printed)}</strong>. Check the PDF for a missed or misread line.</>}
      </div>

      <datalist id="pfi-products">{products.map((p) => <option key={p.product_code} value={label(p)} />)}</datalist>
      <datalist id="pfi-units">{units.map((u) => <option key={u} value={u} />)}</datalist>

      <ol className="pfi-lines">
        {lines.map((l, i) => {
          const s = state[i];
          const p = byCode.get(s.product);
          const want = round(s.total);
          const diff = lotBalance(s.total, s.lots);
          const sameUnit = unitKey(l.unit) === unitKey(p?.unit ?? null);
          const per = s.total / l.qty;
          const how = s.editing ? { text: "New item", cls: "ok" }
            : s.product && s.product !== (l.match.product_code ?? "") ? { text: "Chosen by you", cls: "ok" } : HOW[l.match.how];
          const it = s.item;
          const setItem = (patch: Partial<NewItem>) => update(i, { item: { ...it!, ...patch } });
          return (
            <li key={l.id} className={`panel pfi-line${s.skip ? " skipped" : ""}`}>
              <div className="pfi-head">
                <span className="pfi-no">{l.line_no}</span>
                <div className="pfi-desc">
                  <strong>{l.description}</strong>
                  <span className="muted small">{l.item_code ? `Item ${l.item_code} · ` : ""}{fmt(l.qty)} {l.unit ?? ""}{l.unit_price !== null ? ` at ${fmt(l.unit_price)}${invoice.currency ? ` ${invoice.currency}` : ""}` : ""}</span>
                </div>
                <label className="check small"><input type="checkbox" checked={s.skip} onChange={(e) => update(i, { skip: e.target.checked })} /> Not a stock item, skip</label>
              </div>

              {!s.skip && <>
                <div className="pfi-row">
                  {s.editing && it ? (
                    <div className="pfi-new" style={{ flex: "1 1 420px" }}>
                      <span className="small">New stock item <span className={`pfi-how ${how.cls}`}>{how.text}</span>
                        <button type="button" className="linklike" onClick={() => update(i, { editing: false, product: "" })}>Cancel, pick an existing product</button></span>
                      <div className="pfi-new-grid">
                        <label>Code<input value={it.product_code} onChange={(e) => setItem({ product_code: e.target.value })} style={{ width: 110 }} /></label>
                        <label style={{ flex: "1 1 260px" }}>Name<input value={it.product_name} onChange={(e) => setItem({ product_name: e.target.value })} /></label>
                        <label>Unit<input list="pfi-units" value={it.unit} onChange={(e) => setItem({ unit: e.target.value })} style={{ width: 90 }} /></label>
                        <label>Group
                          <select value={it.group_name} onChange={(e) => setItem({ group_name: e.target.value })}>
                            <option value="">Unclassified</option>
                            {groups.map((g) => <option key={g} value={g}>{g}</option>)}
                          </select>
                        </label>
                        <label>Lead time (months)<input type="number" min="0" step="0.5" placeholder={String(defaultLead)} value={it.lead_time_months ?? ""}
                          onChange={(e) => setItem({ lead_time_months: e.target.value === "" ? null : Number(e.target.value) })} style={{ width: 90 }} /></label>
                      </div>
                      <span className="muted small">Use the same code you will give it in the accounting software, so the next product import joins up with it.</span>
                    </div>
                  ) : (
                    <div className="pfi-pick" style={{ flex: "1 1 420px" }}>
                      <span className="small"><label htmlFor={`pfi-p-${l.id}`}>Our product</label> <span className={`pfi-how ${how.cls}`}>{how.text}</span>
                        <button type="button" className="linklike" onClick={() => startNewItem(i)}>+ New stock item</button></span>
                      <input id={`pfi-p-${l.id}`} list="pfi-products" placeholder="Type a name or code" defaultValue={p ? label(p) : ""} key={s.product}
                        onBlur={(e) => {
                          const code = e.target.value.split(" · ")[0].trim();
                          if (code !== s.product) update(i, { product: known.has(code) ? code : "" });
                        }} />
                    </div>
                  )}
                  <label>
                    <span>{fmt(l.qty)} {l.unit || "on the PFI"} is, in our unit</span>
                    <span className="pfi-factor">
                      <input type="number" min="0" step="any" value={s.total} onChange={(e) => update(i, { total: Number(e.target.value) })} />
                      <span>{p?.unit ?? ""}</span>
                    </span>
                    {!sameUnit && s.total > 0 && <span className="muted small pfi-per">1 {p?.unit ?? "unit"} = {fmt(1 / per)} {l.unit || "PFI units"}</span>}
                  </label>
                </div>
                {!s.editing && l.match.candidates.length > 0 && !(l.match.how === "remembered" || l.match.how === "code") && (
                  <div className="pfi-suggest small">
                    <span className="muted">Closest:</span>
                    {l.match.candidates.slice(0, 3).map((c) => (
                      <button type="button" key={c.product_code} className={`chip${c.product_code === s.product ? " on" : ""}`} onClick={() => update(i, { product: c.product_code })}>
                        {c.product_name} <span className="muted">{Math.round(c.score * 100)}%</span>
                      </button>
                    ))}
                  </div>
                )}

                <div className="pfi-lots">
                  <div className="pfi-lots-head small">
                    <strong>Lots</strong>
                    <span className={diff === 0 ? "up" : "down"}>
                      {diff === 0 ? `All ${fmt(want)} ${p?.unit ?? ""} allotted` : `${fmt(round(want - diff))} of ${fmt(want)} ${p?.unit ?? ""} allotted, ${diff > 0 ? `${fmt(diff)} left` : `${fmt(-diff)} too many`}`}
                    </span>
                  </div>
                  {s.lots.map((lot, k) => (
                    <div className="pfi-lot" key={k}>
                      <select aria-label="Expected month" value={lot.month} onChange={(e) => setLots(i, s.lots.map((x, j) => (j === k ? { ...x, month: Number(e.target.value) } : x)))}>
                        {months.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
                      </select>
                      <input aria-label="Quantity" type="number" min="0" step="any" value={lot.qty}
                        onChange={(e) => setLots(i, s.lots.map((x, j) => (j === k ? { ...x, qty: Number(e.target.value) } : x)))} />
                      {s.lots.length > 1 && <button type="button" className="secondary" onClick={() => setLots(i, s.lots.filter((_, j) => j !== k))}>Remove</button>}
                    </div>
                  ))}
                  <div className="pfi-lot-actions small">
                    <button type="button" className="secondary" onClick={() => {
                      const last = s.lots.at(-1)?.month ?? now;
                      setLots(i, [...s.lots, { month: Math.min(last + 1, months.at(-1)!.value), qty: diff > 0 ? diff : 0 }]);
                    }}>Add lot</button>
                    <label className="inline">Split evenly over
                      <select value="" onChange={(e) => {
                        const n = Number(e.target.value);
                        if (!n) return;
                        const first = s.lots[0]?.month ?? arrival(s.product, s.editing ? s.item : null);
                        setLots(i, splitEvenly(want, n).map((q, j) => ({ month: Math.min(first + j, months.at(-1)!.value), qty: q })));
                      }}>
                        <option value="">…</option>
                        {[2, 3, 4, 5, 6].map((n) => <option key={n} value={n}>{n} months</option>)}
                      </select>
                    </label>
                    {used > 1 && <button type="button" className="secondary" onClick={() => copySplitToAll(i)}>Use this split for every line</button>}
                  </div>
                </div>
              </>}
            </li>
          );
        })}
      </ol>

      <section className="panel form pfi-save">
        <label>Status<select value={status} onChange={(e) => setStatus(e.target.value as "ordered" | "shipped")}><option value="ordered">Ordered</option><option value="shipped">Shipped</option></select></label>
        <label className="check small" style={{ flexDirection: "row" }}><input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} /> Remember these links for this supplier&apos;s next PFI</label>
        <button type="button" onClick={save} disabled={saving || problems.length > 0}>{saving ? "Saving…" : `Add ${used} line${used === 1 ? "" : "s"} to the pipeline`}</button>
        {(problems.length > 0 || error) && (
          <ul className="pfi-problems small" role="alert">
            {error && <li>{error}</li>}
            {problems.slice(0, 8).map((p) => <li key={p}>{p}</li>)}
            {problems.length > 8 && <li>and {problems.length - 8} more</li>}
          </ul>
        )}
      </section>
    </>
  );
}
