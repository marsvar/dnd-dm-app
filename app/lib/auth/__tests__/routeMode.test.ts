import test from "node:test";
import assert from "node:assert/strict";
import { getRouteMode } from "../routeMode.ts";

test("routes are public, account, player or DM", () => {
  assert.equal(getRouteMode("/login"), "public");
  assert.equal(getRouteMode("/player/welcome"), "public");
  assert.equal(getRouteMode("/signup/dm"), "public");
  assert.equal(getRouteMode("/campaigns"), "account");
  assert.equal(getRouteMode("/admin/users"), "account");
  assert.equal(getRouteMode("/player/onboarding"), "account");
  assert.equal(getRouteMode("/player"), "player");
  assert.equal(getRouteMode("/player/party"), "player");
});

test("anything not listed is a DM page, including the combat screen", () => {
  for (const path of ["/", "/pcs", "/notes", "/encounters/player", "/playerlist"]) {
    assert.equal(getRouteMode(path), "dm", path);
  }
});
