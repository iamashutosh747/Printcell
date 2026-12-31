import assert from "node:assert/strict";
import { test } from "node:test";
import { billBand, chequeWhen, chequeWindow, filterCustomers, money, short, type Cheque, type Customer } from "./rules.ts";

const customer = (o: Partial<Customer>) => ({ gl_code: "1", customer_name: "A", total_due: 0, status: "Green", agent_name: null, ...o }) as Customer;

test("money and lakh/crore formatting", () => {
  assert.equal(money(-1234.5), "(1,234.50)");
  assert.equal(money(null), "–");
  assert.equal(short(250000), "2.5 L");
  assert.equal(short(12000000), "1.20 Cr");
});

test("bills are banded against the customer's credit days", () => {
  assert.equal(billBand(30, 30), "ok");
  assert.equal(billBand(31, 30), "warn");
  assert.equal(billBand(61, 30), "bad");
  assert.equal(billBand(null, 30), null);
});

test("worst status sorts first, then dues; agent filter includes no-agent", () => {
  const list = [customer({ gl_code: "g", status: "Green", total_due: 900 }), customer({ gl_code: "k", status: "Black", total_due: 1, agent_name: "R" }),
    customer({ gl_code: "g2", status: "Green", total_due: 1000 })];
  const f = { status: "All" as const, agent: "", q: "", sort: "risk" as const };
  assert.deepEqual(filterCustomers(list, f).map((c) => c.gl_code), ["k", "g2", "g"]);
  assert.deepEqual(filterCustomers(list, { ...f, agent: "__none" }).map((c) => c.gl_code), ["g2", "g"]);
});

test("cheques to send are those dated up to tomorrow", () => {
  assert.equal(chequeWhen({ age: 3 }), "Overdue");
  assert.equal(chequeWhen({ age: 0 }), "Today");
  assert.equal(chequeWhen({ age: -1 }), "Tomorrow");
  assert.equal(chequeWhen({ age: -2 }), null);
  const rows = [{ age: -2, v_number: "x" }, { age: 0, v_number: "y" }] as Cheque[];
  assert.deepEqual(chequeWindow(rows).map((p) => p.v_number), ["y"]);
});

test("a sent tick covers one Print Cell voucher, or one customer and agent part of a Biz Print voucher", async () => {
  const { chequeKey } = await import("./rules.ts");
  const p = { v_number: "PDC-1", gl_code: "10", agent_name: "Saman Jha" };
  assert.equal(chequeKey({ ...p, company: "pc" }), chequeKey({ ...p, company: "pc", agent_name: null }));
  assert.notEqual(chequeKey({ ...p, company: "pc" }), chequeKey({ ...p, company: "biz" }));
  assert.notEqual(chequeKey({ ...p, company: "biz" }), chequeKey({ ...p, company: "biz", agent_name: "Roshan Ghimire" }));
});
