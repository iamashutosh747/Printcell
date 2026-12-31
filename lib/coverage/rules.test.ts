import assert from "node:assert/strict";
import { test } from "node:test";
import { groupDispatch, isStale, resolveFy, type DispatchRow } from "./rules.ts";

const fys = [{ code: "82-83", start: "2025-07-17", end: "2026-07-16" }, { code: "83-84", start: "2026-07-17", end: "2027-07-16" }];

test("period picks this year, last year or both", () => {
  assert.deepEqual(resolveFy(undefined, fys, "2026-12-30").codes, ["83-84"]);
  assert.deepEqual(resolveFy("last", fys, "2026-12-30").codes, ["82-83"]);
  assert.deepEqual(resolveFy("both", fys, "2026-12-30").codes, ["82-83", "83-84"]);
  assert.equal(resolveFy("nonsense", fys, "2026-12-30").key, "current");
});

test("a machine is stale after a week without readings", () => {
  const now = new Date("2026-12-30").getTime();
  assert.equal(isStale("2026-12-25", now), false);
  assert.equal(isStale("2026-12-20", now), true);
  assert.equal(isStale(null, now), true);
});

test("customers take their worst line and sort worst first", () => {
  const row = (group_id: number, cost_centre: string, status: string, excess: number) =>
    ({ group_id, cost_centre, status, excess, part: "TN-K", issued: 1, expected: 1, expected_now: 1, machines: "" }) as DispatchRow;
  const got = groupDispatch([row(1, "KM - Alpha", "GREEN", 0), row(2, "Beta", "RED", 2), row(1, "KM - Alpha", "AMBER", 0.4), row(3, "Gamma", "RED", 5)]);
  assert.deepEqual(got.map((c) => [c.name, c.status]), [["Gamma", "RED"], ["Beta", "RED"], ["Alpha", "AMBER"]]);
});
