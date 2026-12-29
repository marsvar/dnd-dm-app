import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  editEncounterDetails,
  editEncounterParticipants,
  rebuildEncounterFromEvents,
  syncPcDeathSaves,
} from "../encounterEdits.ts";
import type { Encounter, EncounterBaseline, EncounterParticipant, Pc } from "../../models/types.ts";
import type { EncounterEvent } from "../encounterEvents.ts";

const at = "2026-12-29T00:00:00.000Z";
const goblin: Omit<EncounterParticipant, "id"> = {
  name: "Goblin 1",
  kind: "monster",
  initiative: null,
  ac: 15,
  maxHp: 7,
  currentHp: 7,
  tempHp: null,
  conditions: [],
  deathSaves: null,
};
const baseline: EncounterBaseline = {
  id: "enc",
  name: "Bridge",
  round: 1,
  isRunning: false,
  activeParticipantId: null,
  participants: [{ ...goblin, id: "g1" }],
};
const rolled: EncounterEvent[] = [
  { id: "e1", at, t: "INITIATIVE_SET", participantId: "g1", value: 12 },
];

// A reload keeps only the snapshot and the log.
const reload = (encounter: Encounter) =>
  rebuildEncounterFromEvents(encounter.eventLogBase!, encounter.eventLog);
const base = (encounter: Encounter) => encounter.eventLogBase!;

for (const [label, log] of [
  ["before the first event", []],
  ["after the first event", rolled],
] as const) {
  describe(`builder edits ${label}`, () => {
    const start = rebuildEncounterFromEvents(baseline, [...log]);

    it("keeps an added participant after a reload", () => {
      const next = editEncounterParticipants(
        start,
        base(start),
        { t: "PARTICIPANT_ADDED", participant: { ...goblin, name: "Goblin 2" } },
        { id: "add", at }
      );
      assert.deepEqual(next.participants.map((p) => p.name), ["Goblin 1", "Goblin 2"]);
      assert.deepEqual(reload(next).participants, next.participants);
    });

    it("keeps a removal after a reload", () => {
      const next = editEncounterParticipants(
        start,
        base(start),
        { t: "PARTICIPANT_REMOVED", participantId: "g1" },
        { id: "rm", at }
      );
      assert.equal(next.participants.length, 0);
      assert.equal(reload(next).participants.length, 0);
    });

    it("keeps changed AC and HP after a reload", () => {
      const next = editEncounterParticipants(
        start,
        base(start),
        { t: "PARTICIPANT_UPDATED", participantId: "g1", changes: { ac: 17, maxHp: 20, currentHp: 20 } },
        { id: "up", at }
      );
      const p = reload(next).participants[0];
      assert.deepEqual([p.ac, p.maxHp, p.currentHp], [17, 20, 20]);
      assert.equal(p.initiative, start.participants[0].initiative);
    });

    it("keeps a new name after a reload", () => {
      const next = editEncounterDetails(start, { name: "Troll bridge" });
      assert.equal(next.name, "Troll bridge");
      assert.equal(reload(next).name, "Troll bridge");
    });
  });
}

describe("typing in a field", () => {
  it("is one undo step, with a new event id so cloud merge sees the change", () => {
    const start = rebuildEncounterFromEvents(baseline, rolled);
    const type = (encounter: Encounter, hp: number, id: string) =>
      editEncounterParticipants(
        encounter,
        base(encounter),
        { t: "PARTICIPANT_UPDATED", participantId: "g1", changes: { maxHp: hp, currentHp: hp } },
        { id, at }
      );
    const next = type(type(start, 1, "k1"), 14, "k2");
    assert.deepEqual(next.eventLog.map((e) => e.id), ["e1", "k2"]);
    assert.equal(next.participants[0].currentHp, 14);
  });
});

describe("syncPcDeathSaves", () => {
  const start: EncounterBaseline = {
    ...baseline,
    participants: [{ ...goblin, id: "p1", name: "Pip", kind: "pc", refId: "pip", currentHp: 0 }],
  };
  const saves = { successes: 1, failures: 2, stable: false };
  const none = { successes: 0, failures: 0, stable: false };
  const log: EncounterEvent[] = [
    { id: "e1", at, t: "DEATH_SAVES_SET", participantId: "p1", pcId: "pip", value: saves },
    { id: "e2", at, t: "HEAL_APPLIED", participantId: "p1", amount: 4 },
  ];
  const fresh = rebuildEncounterFromEvents(start, []);
  const dying = rebuildEncounterFromEvents(start, log.slice(0, 1));
  const healed = rebuildEncounterFromEvents(start, log);
  const pcs = [{ id: "pip", deathSaves: saves }, { id: "other", deathSaves: saves }] as Pc[];

  it("clears on heal and restores when the heal is undone", () => {
    const cleared = syncPcDeathSaves(pcs, dying, healed);
    assert.deepEqual(cleared.map((pc) => pc.deathSaves), [none, saves]);
    assert.deepEqual(syncPcDeathSaves(cleared, healed, dying), pcs);
  });

  it("resets when the only death save is undone", () => {
    assert.deepEqual(syncPcDeathSaves(pcs, dying, fresh)[0].deathSaves, none);
  });

  it("leaves the records alone when nothing changed", () => {
    assert.equal(syncPcDeathSaves(pcs, healed, healed), pcs);
  });
});
