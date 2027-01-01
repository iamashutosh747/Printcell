import assert from "node:assert/strict";
import { test } from "node:test";
import { bizCustomers, openBills, type BizBill, type BizPdc } from "./biz.ts";

const TODAY = "2027-01-01";
const ago = (n: number) => new Date(Date.parse(TODAY) - n * 86_400_000).toISOString().slice(0, 10);
const bill = (v_no: string, age: number, amount: number, cls_code: number | null = 8, gl_code = "1"): BizBill => ({ v_no, v_date: ago(age), gl_code, customer_name: "X", cls_code, amount });
const pdc = (v_number: string, late: number, amount: number, cls_code: number | null = 8, gl_code = "1"): BizPdc => ({ v_number, gl_code, customer_name: "X", cls_code, amount, cheque_no: v_number, cheque_date: ago(late) });
const one = (book: "digital" | "paper", bills: BizBill[], pdcs: BizPdc[] = [], credit_days: Record<string, number> = {}, bill_limits?: Record<string, number>) => bizCustomers({ bills, pdcs, credit_days, bill_limits }, book, TODAY)[0];
const bills = (n: number, age = 8, cls = 8) => Array.from({ length: n }, (_, i) => bill(`B${i}`, age, 100, cls));

test("credits pay off the oldest bills first", () => {
  const open = openBills([bill("new", 5, 100), bill("old", 90, 100), bill("credit", 1, -130)], TODAY, 7);
  assert.deepEqual(open.map((b) => [b.v_no, b.open]), [["new", 70]]);
});

test("a credit stays within its class and the dues are net", () => {
  const c = one("digital", [bill("a", 20, 100, 8), bill("cr", 1, -100, 10)]);
  assert.equal(c.dues, 0);
  assert.equal(c.overdueValue, 100);
});

test("digital: a bill is overdue after 7 days, and the count sets the colour", () => {
  assert.equal(one("digital", bills(6, 7)).overdueBills, 0);
  assert.deepEqual([0, 2, 3, 4, 5, 6, 9].map((n) => one("digital", [bill("z", 1, 1), ...bills(n)]).status), ["Green", "Green", "Yellow", "Red", "Blue", "Black", "Black"]);
});

test("digital: PDC rules come before the count", () => {
  assert.equal(one("digital", bills(6), [pdc("p", 1, 1)]).status, "Gray");
  assert.equal(one("digital", bills(6), [pdc("p", -5, 601)]).status, "Green");
  assert.equal(one("digital", bills(1), ["a", "b", "c", "d"].map((v) => pdc(v, 1, 1))).status, "Black");
  assert.equal(one("digital", bills(1), ["a", "b", "c"].map((v) => pdc(v, 1, 1))).status, "Gray");
});

test("digital: a cheque split across classes counts once, and Others never colours", () => {
  assert.equal(one("digital", [], [pdc("a", 1, 1, 8), pdc("a", 1, 1, 9)]).overduePdcs, 1);
  const c = one("digital", bills(6, 30, 14), [pdc("o", 5, 1, 14)]);
  assert.equal(c.status, "Green");
  assert.equal(c.dues, 600);
});

test("paper: rules in order", () => {
  const paper = (age: number, cheques: BizPdc[] = [], days?: number) => one("paper", [bill("a", age, 100, 12)], cheques, days === undefined ? {} : { "1": days }).status;
  const late = [pdc("p", 1, 1, 12)];
  assert.equal(paper(30), "Green");
  assert.equal(paper(31), "Red");
  assert.equal(paper(46), "Blue");
  assert.equal(paper(10, late), "Gray");
  assert.equal(paper(91, late), "Black");
  assert.equal(paper(46, late), "Blue");
  assert.equal(paper(91), "Blue");
  assert.equal(paper(91, [pdc("p", -1, 100, 12)]), "Green");
  assert.equal(paper(91, [pdc("p", 1, 500, 12)]), "Black"); // cover does not count while a PDC is overdue
  assert.equal(paper(50, [], 60), "Green");
});

test("a customer with both kinds appears in both books with its own amounts", () => {
  const data = { bills: [bill("a", 1, 10, 8), bill("b", 1, 20, 13), bill("c", 1, 5, null)], pdcs: [], credit_days: {} };
  assert.equal(bizCustomers(data, "digital", TODAY)[0].dues, 15);
  assert.equal(bizCustomers(data, "paper", TODAY)[0].dues, 20);
});

test("digital: a customer's own limit shifts the colour steps", () => {
  const colours = (max: number, counts: number[]) => counts.map((n) => one("digital", [bill("z", 1, 1), ...bills(n)], [], {}, { "1": max }).status);
  assert.deepEqual(colours(4, [4, 5, 6, 7, 8]), ["Green", "Yellow", "Red", "Blue", "Black"]);
  assert.deepEqual(colours(8, [8, 9, 12]), ["Green", "Yellow", "Black"]);
});

test("digital: AMC and Machine are never overdue, but still count in dues and PDCs", () => {
  const c = one("digital", [bill("m", 90, 100, 10), bill("a", 90, 50, 9)], ["a", "b", "c", "d"].map((v) => pdc(v, 5, 1, v < "c" ? 9 : 10)));
  assert.deepEqual([c.overdueBills, c.overdueValue, c.overduePdcs, c.dues, c.pdc, c.status], [0, 0, 0, 150, 4, "Green"]);
});
