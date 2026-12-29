import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { buildInvitePc } from "../invitePc.ts";

describe("buildInvitePc", () => {
  it("fills in a full sheet from the onboarding form", () => {
    const pc = buildInvitePc({ name: " Val ", className: "", race: "Human", level: 5 });
    assert.equal(pc.name, "Val");
    assert.equal(pc.className, "Adventurer");
    assert.equal(pc.proficiencyBonus, 3);
    assert.equal(pc.currentHp, pc.maxHp);
    assert.equal(pc.abilities.str, 10);
    assert.deepEqual(pc.weapons, []);
  });

  it("keeps imported values but drops fields the player may not set", () => {
    const pc = buildInvitePc({ id: "x", pin: "1", persistToCloud: false, name: "A", maxHp: 30, currentHp: 12, level: 99 });
    assert.equal(pc.currentHp, 12);
    assert.equal(pc.level, 20);
    assert.equal("id" in pc || "pin" in pc || "persistToCloud" in pc, false);
  });
});
