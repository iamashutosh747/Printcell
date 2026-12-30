import assert from "node:assert/strict";
import { test } from "node:test";
import { adToBs, bsToAd, fiscalYearMonths, fiscalYearOf, fmtIso } from "./bs-calendar.ts";
import { engineerAtLimit, expectedVisits, schStatus, splitTroubleshooting, weekDates } from "./rules.ts";

test("calendar converts both ways and finds the fiscal year", () => {
  const bs = adToBs("2026-12-30")!;
  assert.equal(fmtIso(bsToAd(bs.year, bs.month, bs.date)!), "2026-12-30");
  assert.equal(fiscalYearOf(new Date(2026, 11, 30)), 2083);
  assert.equal(fiscalYearMonths(2083).length, 12);
});

test("schedule status boundaries", () => {
  assert.equal(schStatus(null, "2026-12-30"), "new");
  assert.equal(schStatus("2026-12-29", "2026-12-30"), "overdue");
  assert.equal(schStatus("2027-01-06", "2026-12-30"), "due_soon");
  assert.equal(schStatus("2027-01-07", "2026-12-30"), "ok");
});

test("the week runs Sunday to Friday", () => {
  const days = weekDates("2026-12-30", 0);
  assert.equal(days.length, 6);
  assert.equal(fmtIso(days[0]), "2026-12-27");
  assert.equal(fmtIso(days[5]), "2027-01-01");
});

test("a fifth customer on a day is blocked, one already booked is not", () => {
  const loads = { "d|7": new Set([1, 2, 3, 4]) };
  assert.equal(engineerAtLimit(loads, "d", 5, 7), true);
  assert.equal(engineerAtLimit(loads, "d", 4, 7), false);
});

test("expected visits count from the install date or year start", () => {
  const c = { machines: [], initial_last_visit: "2020-01-01", sch_interval_days: 21 };
  assert.equal(expectedVisits(c, "2026-07-17", "2027-07-16", "2026-08-27"), 2);
  assert.equal(expectedVisits({ ...c, initial_last_visit: null }, "2026-07-17", "2027-07-16", "2026-08-27"), null);
});

test("troubleshooting keeps older free text apart from the checklist", () => {
  assert.deepEqual(splitTroubleshooting("Clean glass\nBelt changed"), { checked: ["Clean glass"], others: ["Belt changed"] });
});
