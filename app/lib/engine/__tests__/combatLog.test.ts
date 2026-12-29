import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { recentCombatLog } from "../combatLog.ts";
import { rebuildEncounterFromEvents } from "../encounterEdits.ts";
import type { EncounterBaseline, EncounterParticipant } from "../../models/types.ts";
import type { EncounterEvent, EncounterEventInput } from "../encounterEvents.ts";

const creature = (id: string, name: string, initiative: number): EncounterParticipant => ({
  id, name, initiative, kind: "monster", ac: 15, maxHp: 7, currentHp: 7, tempHp: null, conditions: [], deathSaves: null,
});
const baseline: EncounterBaseline = {
  id: "enc", name: "Bridge", round: 1, isRunning: true, activeParticipantId: "a",
  participants: [creature("a", "Ogre", 12), creature("b", "Goblin", 5)],
};
const run = (...inputs: EncounterEventInput[]) =>
  rebuildEncounterFromEvents(
    baseline,
    inputs.map((e, i) => ({ ...e, id: `e${i}`, at: "2026-12-29T00:00:00.000Z" }) as EncounterEvent)
  );
const texts = (...inputs: EncounterEventInput[]) => recentCombatLog(run(...inputs), 10).map((l) => l.text);

describe("recentCombatLog", () => {
  it("lists the newest first, and says when someone goes down", () => {
    assert.deepEqual(
      texts(
        { t: "DAMAGE_APPLIED", participantId: "b", amount: 3 },
        { t: "DAMAGE_APPLIED", participantId: "b", amount: 9 },
        { t: "HEAL_APPLIED", participantId: "b", amount: 2 }
      ),
      ["Goblin regained 2 HP", "Goblin took 9 damage and is down", "Goblin took 3 damage"]
    );
  });

  it("names only the conditions that changed", () => {
    assert.deepEqual(
      texts(
        { t: "CONDITIONS_SET", participantId: "b", value: ["Prone"] },
        { t: "CONDITIONS_SET", participantId: "b", value: ["Prone", "Poisoned"] },
        { t: "CONDITIONS_SET", participantId: "b", value: ["Poisoned"] }
      ),
      ["Goblin is no longer prone", "Goblin is poisoned", "Goblin is prone"]
    );
  });

  it("gives each line its round and leaves out turns and notes", () => {
    const encounter = run(
      { t: "DAMAGE_APPLIED", participantId: "b", amount: 1 },
      { t: "TURN_ADVANCED", direction: 1 },
      { t: "TURN_ADVANCED", direction: 1 },
      { t: "NOTES_SET", participantId: "b", value: "Runs" },
      { t: "DAMAGE_APPLIED", participantId: "b", amount: 1 }
    );
    assert.deepEqual(recentCombatLog(encounter, 10).map((l) => l.round), [2, 1]);
    assert.equal(recentCombatLog(encounter, 1).length, 1);
  });

  it("names who rolled, and still names a creature that has left", () => {
    assert.deepEqual(
      texts(
        { t: "ROLL_RECORDED", actorId: "a", mode: "digital", context: "Club attack vs Goblin", formula: "1d20", rawRolls: [9], total: 15 },
        { t: "PARTICIPANT_REMOVED", participantId: "b" }
      ),
      ["Goblin left", "Ogre: Club attack vs Goblin, 15"]
    );
  });
});
