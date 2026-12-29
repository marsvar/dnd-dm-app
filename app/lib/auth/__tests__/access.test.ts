import test from "node:test";
import assert from "node:assert/strict";
import {
  NEW_ACCOUNT,
  activeAdminRole,
  getUserPermissions,
  getUsersToAdd,
  needsDecision,
  type ManagedUser,
} from "../access.ts";

const user = (changes: Partial<ManagedUser> = {}): ManagedUser => ({
  ...NEW_ACCOUNT,
  status: "approved",
  user_id: "u",
  email: "u@example.test",
  display_name: "U",
  created_at: "2026-01-01T00:00:00Z",
  last_sign_in_at: null,
  campaigns_led: 0,
  ...changes,
});

const allowed = (...args: Parameters<typeof getUserPermissions>) =>
  Object.entries(getUserPermissions(...args))
    .filter(([, yes]) => yes)
    .map(([name]) => name);

test("an admin approves and gives DM access, and nothing more", () => {
  assert.deepEqual(allowed("admin", "me", user({ status: "pending" })), ["approve"]);
  assert.deepEqual(allowed("admin", "me", user({ wants_dm: true })), ["giveDm", "declineDm"]);
  assert.deepEqual(allowed("admin", "me", user({ is_dm: true })), []);
  assert.deepEqual(allowed("admin", "me", user({ status: "blocked" })), []);
  assert.deepEqual(allowed("admin", "u", user()), [], "own account");
});

test("a site admin does everything except change their own status and role", () => {
  assert.deepEqual(allowed("site_admin", "me", user({ is_dm: true })), ["removeDm", "block", "setAdminRole"]);
  assert.deepEqual(allowed("site_admin", "me", user({ status: "blocked" })), ["unblock"]);
  assert.deepEqual(allowed("site_admin", "u", user()), ["giveDm"]);
});

test("others can do nothing, and a blocked admin is not an admin", () => {
  assert.deepEqual(allowed(null, "me", user({ status: "pending", wants_dm: true })), []);
  assert.equal(activeAdminRole(user({ admin_role: "site_admin", status: "blocked" })), null);
  assert.equal(activeAdminRole(user({ admin_role: "admin" })), "admin");
  assert.equal(activeAdminRole(null), null);
});

test("new accounts and DM requests need a decision", () => {
  assert.equal(needsDecision(NEW_ACCOUNT), true);
  assert.equal(needsDecision(user({ wants_dm: true })), true);
  assert.equal(needsDecision(user()), false);
  assert.equal(needsDecision(user({ status: "blocked", wants_dm: true })), false);
});

test("an admin can add approved accounts that are not in the campaign yet", () => {
  const users = [
    user({ user_id: "me" }),
    user({ user_id: "in", display_name: "Already in" }),
    user({ user_id: "zoe", display_name: "Zoe", is_dm: true }),
    user({ user_id: "mail", display_name: null, email: "bo@example.test" }),
    user({ user_id: "new", status: "pending" }),
    user({ user_id: "out", status: "blocked" }),
  ];
  assert.deepEqual(getUsersToAdd(users, "me", ["in"]).map((u) => u.user_id), ["mail", "zoe"]);
});
