import test from "node:test";
import assert from "node:assert/strict";
import { challengeOf, summarizeEncounter } from "../encounterSummary.ts";
import type { EncounterParticipant } from "../../models/types";

const creature = (over: Partial<EncounterParticipant>): EncounterParticipant => ({
  id: "x", name: "X", kind: "monster", initiative: null, ac: 11, maxHp: 59, currentHp: 59,
  tempHp: 0, conditions: [], deathSaves: null, ...over,
});
const monsters = new Map([["ogre", { challenge: "2" }]]);
const pcs = new Map([["pip", { level: 3 }]]);

test("uses the stat block's challenge, estimates without one, and skips characters", () => {
  assert.equal(challengeOf(creature({ refId: "ogre" }), monsters), "2");
  assert.ok(challengeOf(creature({ kind: "npc" }), monsters));
  assert.equal(challengeOf(creature({ kind: "pc", refId: "pip" }), monsters), null);
});

test("sums challenge and rates the encounter for the characters in it", () => {
  const ogre = creature({ refId: "ogre" });
  const alone = summarizeEncounter([ogre], monsters, pcs);
  assert.equal(alone.totalCr, "2");
  assert.equal(alone.partySize, 0);
  assert.equal(alone.difficulty, "No Party");

  const withParty = summarizeEncounter([ogre, creature({ kind: "pc", refId: "pip" })], monsters, pcs);
  assert.equal(withParty.partySize, 1);
  assert.equal(withParty.baseXp, 450);
  assert.notEqual(withParty.difficulty, "No Party");
});
