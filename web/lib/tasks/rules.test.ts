import assert from "node:assert/strict";
import test from "node:test";
import { fmtBS, match, nextDue, occurrences, state, toBS } from "./rules.ts";

test("BS dates", () => {
  assert.deepEqual(toBS("2021-04-14"), { y: 2078, m: 1, d: 1 });
  assert.equal(fmtBS("2021-04-15", false), "Baisakh 2");
});

test("a Saturday task is due on the Sunday after", () => {
  const rule = { type: "once", date: "2026-12-26" } as const; // a Saturday
  assert.equal(match(rule, "2026-12-26"), null);
  assert.deepEqual(match(rule, "2026-12-27"), { from: "2026-12-27" });
});

test("occurrences carry their completion and state", () => {
  const task = { id: "t", rule: { type: "daily" } as const, start_date: "2026-12-27", active: true };
  const occ = occurrences([task], [{ task_id: "t", due_date: "2026-12-28", status: "approved" }], "2026-12-25", "2026-12-29");
  assert.deepEqual(occ.map((o) => state(o, "2026-12-29")), ["overdue", "approved", "pending"]);
  assert.equal(nextDue({ ...task, active: false }, "2026-12-29"), null);
});
