import test from "node:test";
import assert from "node:assert/strict";
import { shouldShowCombatActivePill as shows } from "../combatUi.ts";

test("shows pill on DM pages with a running encounter", () => {
  assert.equal(shows("/encounters", true), true);
  assert.equal(shows("/encounters", false), false);
});

test("hides pill in combat itself, on player pages and outside a campaign", () => {
  for (const path of ["/encounters/player", "/player/encounter", "/player", "/campaigns", "/login"]) {
    assert.equal(shows(path, true), false, path);
  }
});

test("hides pill on the overview, which has its own button", () => {
  assert.equal(shows("/", true), false);
});
