import test from "node:test";
import assert from "node:assert/strict";
import { rollLogText } from "../rollLog.ts";

test("rollLogText leaves out the default label", () => {
  assert.equal(rollLogText("Zoe", 17, "Stealth"), "Zoe rolled 17 — Stealth");
  assert.equal(rollLogText("Zoe", 17, "Roll"), "Zoe rolled 17");
});
