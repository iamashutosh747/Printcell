import assert from "node:assert/strict";
import { test } from "node:test";
import { canOpen, type Me } from "./access.ts";
import { APPS } from "./apps.ts";

const nobody: Me = {
  id: "1", username: "u", full_name: "U", is_admin: false, active: true,
  tasks: null, csrc: null, dpr: null, dpr_biz: null, coverage: null, stock: null, tbo: null,
};

test("no access unless the database grants the app", () => {
  for (const { key } of APPS) assert.equal(canOpen(nobody, key), false);
});

test("a grant opens that app only", () => {
  const me: Me = { ...nobody, stock: { role: "view" } };
  assert.deepEqual(APPS.filter((a) => canOpen(me, a.key)).map((a) => a.key), ["stock"]);
});

test("portal admin does not imply app access", () => {
  assert.equal(canOpen({ ...nobody, is_admin: true }, "dpr"), false);
});

test("inactive or missing people open nothing", () => {
  assert.equal(canOpen({ ...nobody, active: false, csrc: { role: "admin" } }, "csrc"), false);
  assert.equal(canOpen(null, "tasks"), false);
});
