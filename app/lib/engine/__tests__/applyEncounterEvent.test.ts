import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { applyEncounterEvent } from "../applyEncounterEvent.ts";
import type { Encounter, EncounterParticipant } from "../../models/types.ts";
import type { EncounterEvent } from "../encounterEvents.ts";

const createParticipants = (): EncounterParticipant[] => [
  {
    id: "p-1",
    name: "Alpha",
    kind: "pc",
    initiative: 14,
    ac: 15,
    maxHp: 12,
    currentHp: 12,
    tempHp: 0,
    conditions: [],
    deathSaves: null,
  },
  {
    id: "p-2",
    name: "Beta",
    kind: "monster",
    initiative: 10,
    ac: 13,
    maxHp: 9,
    currentHp: 9,
    tempHp: 0,
    conditions: [],
    deathSaves: null,
  },
];

const createEncounter = (overrides: Partial<Encounter> = {}): Encounter => ({
  id: "enc-1",
  name: "Test Encounter",
  round: 1,
  isRunning: false,
  activeParticipantId: null,
  participants: createParticipants(),
  eventLog: [],
  ...overrides,
});

const applyEvents = (baseline: Encounter, events: EncounterEvent[]) => {
  return events.reduce(applyEncounterEvent, { ...baseline, eventLog: [] });
};

describe("applyEncounterEvent", () => {
  it("sets activeParticipantId on COMBAT_STARTED", () => {
    const encounter = createEncounter();
    const event: EncounterEvent = {
      id: "evt-1",
      at: "2026-02-13T00:00:00.000Z",
      t: "COMBAT_STARTED",
    };
    const next = applyEncounterEvent(encounter, event);
    assert.equal(next.activeParticipantId, "p-1");
    assert.equal(next.isRunning, true);
  });

  it("increments round when advancing past end of order", () => {
    const encounter = createEncounter();
    const events: EncounterEvent[] = [
      { id: "evt-1", at: "2026-02-13T00:00:00.000Z", t: "COMBAT_STARTED" },
      { id: "evt-2", at: "2026-02-13T00:00:01.000Z", t: "TURN_ADVANCED", direction: 1 },
      { id: "evt-3", at: "2026-02-13T00:00:02.000Z", t: "TURN_ADVANCED", direction: 1 },
    ];
    const next = applyEvents(encounter, events);
    assert.equal(next.round, 2);
    assert.equal(next.activeParticipantId, "p-1");
  });

  it("stops combat and clears active participant", () => {
    const encounter = createEncounter({ isRunning: true, activeParticipantId: "p-1" });
    const event: EncounterEvent = {
      id: "evt-1",
      at: "2026-02-13T00:00:00.000Z",
      t: "COMBAT_STOPPED",
    };
    const next = applyEncounterEvent(encounter, event);
    assert.equal(next.isRunning, false);
    assert.equal(next.activeParticipantId, null);
  });

  it("sets round to a minimum of 1", () => {
    const encounter = createEncounter({ round: 3 });
    const event: EncounterEvent = {
      id: "evt-1",
      at: "2026-02-13T00:00:00.000Z",
      t: "ROUND_SET",
      value: 0,
    };
    const next = applyEncounterEvent(encounter, event);
    assert.equal(next.round, 1);
  });

  it("clamps damage to zero", () => {
    const encounter = createEncounter({
      participants: [
        {
          id: "p-1",
          name: "Alpha",
          kind: "pc",
          initiative: 10,
          ac: 15,
          maxHp: 12,
          currentHp: 3,
          tempHp: 0,
          conditions: [],
          deathSaves: null,
        },
      ],
    });
    const event: EncounterEvent = {
      id: "evt-1",
      at: "2026-02-13T00:00:00.000Z",
      t: "DAMAGE_APPLIED",
      participantId: "p-1",
      amount: 10,
    };
    const next = applyEncounterEvent(encounter, event);
    assert.equal(next.participants[0].currentHp, 0);
  });

  it("rebuilds correctly after undo", () => {
    const encounter = createEncounter();
    const events: EncounterEvent[] = [
      { id: "evt-1", at: "2026-02-13T00:00:00.000Z", t: "COMBAT_STARTED" },
      { id: "evt-2", at: "2026-02-13T00:00:01.000Z", t: "TURN_ADVANCED", direction: 1 },
      { id: "evt-3", at: "2026-02-13T00:00:02.000Z", t: "TURN_ADVANCED", direction: 1 },
    ];

    const fullState = applyEvents(encounter, events);
    const undoState = applyEvents(encounter, events.slice(0, -1));

    assert.equal(fullState.round, 2);
    assert.equal(undoState.round, 1);
    assert.equal(undoState.activeParticipantId, "p-2");
  });

  it("adds participant from event log with deterministic id", () => {
    const encounter = createEncounter();
    const event: EncounterEvent = {
      id: "evt-add-1",
      at: "2026-02-13T00:00:00.000Z",
      t: "PARTICIPANT_ADDED",
      participant: {
        name: "Gamma",
        kind: "npc",
        initiative: 12,
        ac: 14,
        maxHp: 11,
        currentHp: 11,
        tempHp: 0,
        conditions: [],
        notes: "",
        deathSaves: null,
      },
    };
    const next = applyEncounterEvent(encounter, event);
    assert.equal(next.participants.length, 3);
    const added = next.participants[2];
    assert.equal(added.id, "participant-evt-add-1");
    assert.equal(added.name, "Gamma");
    assert.equal(added.initiative, 12);
  });

  it("removes participant by id", () => {
    const encounter = createEncounter();
    const event: EncounterEvent = {
      id: "evt-rem-1",
      at: "2026-02-13T00:00:00.000Z",
      t: "PARTICIPANT_REMOVED",
      participantId: "p-2",
    };
    const next = applyEncounterEvent(encounter, event);
    assert.equal(next.participants.length, 1);
    assert.equal(next.participants[0].id, "p-1");
  });

  it("rebuilds correctly after participant remove undo", () => {
    const encounter = createEncounter();
    const events: EncounterEvent[] = [
      { id: "evt-1", at: "2026-02-13T00:00:00.000Z", t: "COMBAT_STARTED" },
      {
        id: "evt-2",
        at: "2026-02-13T00:00:01.000Z",
        t: "PARTICIPANT_REMOVED",
        participantId: "p-2",
      },
    ];

    const fullState = applyEvents(encounter, events);
    const undoState = applyEvents(encounter, events.slice(0, -1));

    assert.equal(fullState.participants.length, 1);
    assert.equal(undoState.participants.length, 2);
  });

  it("sets combatMode to 'live' on COMBAT_MODE_SET(live)", () => {
    const encounter = createEncounter();
    const event: EncounterEvent = {
      id: "evt-mode-1",
      at: "2026-02-13T00:00:00.000Z",
      t: "COMBAT_MODE_SET",
      mode: "live",
    };
    const next = applyEncounterEvent(encounter, event);
    assert.equal(next.combatMode, "live");
  });

  it("sets combatMode to 'prep' on COMBAT_MODE_SET(prep)", () => {
    const encounter = createEncounter({ combatMode: "live" });
    const event: EncounterEvent = {
      id: "evt-mode-2",
      at: "2026-02-13T00:00:00.000Z",
      t: "COMBAT_MODE_SET",
      mode: "prep",
    };
    const next = applyEncounterEvent(encounter, event);
    assert.equal(next.combatMode, "prep");
  });

  it("marks encounter completed on ENCOUNTER_COMPLETED", () => {
    const encounter = createEncounter({ isRunning: true });
    const event: EncounterEvent = {
      id: "evt-done-1",
      at: "2026-02-13T00:00:00.000Z",
      t: "ENCOUNTER_COMPLETED",
      notes: "Party survived!",
    };
    const next = applyEncounterEvent(encounter, event);
    assert.equal(next.status, "completed");
    assert.equal(next.isRunning, false);
    assert.equal(next.activeParticipantId, null);
  });

  it("ENCOUNTER_COMPLETED is undoable (event pop restores running state)", () => {
    const encounter = createEncounter();
    const events: EncounterEvent[] = [
      { id: "e1", at: "2026-02-13T00:00:00.000Z", t: "COMBAT_STARTED" },
      { id: "e2", at: "2026-02-13T00:00:01.000Z", t: "ENCOUNTER_COMPLETED" },
    ];
    const completed = applyEvents(encounter, events);
    const beforeComplete = applyEvents(encounter, events.slice(0, 1));
    assert.equal(completed.status, "completed");
    assert.equal(beforeComplete.isRunning, true);
    assert.equal(beforeComplete.status, undefined);
  });

  it("sets concentrating flag on CONCENTRATION_SET", () => {
    const encounter = createEncounter();
    const event: EncounterEvent = {
      id: "evt-conc-1",
      at: "2026-03-17T00:00:00.000Z",
      t: "CONCENTRATION_SET",
      participantId: "p-1",
      value: true,
    };
    const next = applyEncounterEvent(encounter, event);
    const p = next.participants.find((x) => x.id === "p-1")!;
    assert.equal(p.concentrating, true);
    // Other participant unaffected
    assert.equal(next.participants.find((x) => x.id === "p-2")!.concentrating, undefined);
  });

  it("clears concentrating flag on CONCENTRATION_SET false", () => {
    const encounter = createEncounter({
      participants: createParticipants().map((p) =>
        p.id === "p-1" ? { ...p, concentrating: true } : p
      ),
    });
    const event: EncounterEvent = {
      id: "evt-conc-2",
      at: "2026-03-17T00:00:01.000Z",
      t: "CONCENTRATION_SET",
      participantId: "p-1",
      value: false,
    };
    const next = applyEncounterEvent(encounter, event);
    assert.equal(next.participants.find((x) => x.id === "p-1")!.concentrating, false);
  });

  it("CONCENTRATION_SET is undoable (event pop restores prior concentrating state)", () => {
    const encounter = createEncounter();
    const events: EncounterEvent[] = [
      { id: "e-c1", at: "2026-03-17T00:00:00.000Z", t: "CONCENTRATION_SET", participantId: "p-1", value: true },
      { id: "e-c2", at: "2026-03-17T00:00:01.000Z", t: "CONCENTRATION_SET", participantId: "p-1", value: false },
    ];
    const afterBoth = applyEvents(encounter, events);
    const afterFirst = applyEvents(encounter, events.slice(0, 1));
    assert.equal(afterBoth.participants.find((x) => x.id === "p-1")!.concentrating, false);
    assert.equal(afterFirst.participants.find((x) => x.id === "p-1")!.concentrating, true);
  });
});

describe("downed and defeated participants", () => {
  const at = "2026-12-29T00:00:00.000Z";
  const started = () =>
    createEncounter({
      isRunning: true,
      activeParticipantId: "p-1",
      participants: [
        ...createParticipants(),
        { ...createParticipants()[1], id: "p-3", name: "Gamma", initiative: 5 },
      ],
    });
  const next = (id: string): EncounterEvent => ({ id, at, t: "TURN_ADVANCED", direction: 1 });
  const damage = (id: string, participantId: string): EncounterEvent => ({
    id, at, t: "DAMAGE_APPLIED", participantId, amount: 99,
  });

  it("keeps a PC at 0 HP in the turn order", () => {
    const state = applyEvents(started(), [damage("a", "p-1"), next("b"), next("c"), next("d")]);
    assert.equal(state.activeParticipantId, "p-1");
    assert.equal(state.round, 2);
  });

  it("skips a PC with three failed death saves", () => {
    const state = applyEvents(started(), [
      damage("a", "p-1"),
      {
        id: "ds", at, t: "DEATH_SAVES_SET", participantId: "p-1", pcId: "pc-1",
        value: { successes: 0, failures: 3, stable: false },
      },
      next("b"), next("c"), next("d"),
    ]);
    assert.equal(state.activeParticipantId, "p-2");
    assert.equal(state.round, 2);
  });

  it("passes the turn on from a monster defeated on its own turn", () => {
    const state = applyEvents(started(), [next("a"), damage("b", "p-2"), next("c")]);
    assert.equal(state.activeParticipantId, "p-3");
    assert.equal(state.round, 1);
  });

  it("clears death saves when a PC is healed from 0 HP", () => {
    const events: EncounterEvent[] = [
      damage("a", "p-1"),
      {
        id: "ds", at, t: "DEATH_SAVES_SET", participantId: "p-1", pcId: "pc-1",
        value: { successes: 1, failures: 2, stable: false },
      },
    ];
    const healed = applyEvents(started(), [
      ...events,
      { id: "h", at, t: "HEAL_APPLIED", participantId: "p-1", amount: 3 },
    ]);
    assert.equal(healed.participants[0].deathSaves, null);
    // Undo: replaying without the heal brings them back.
    assert.equal(applyEvents(started(), events).participants[0].deathSaves?.failures, 2);
  });

  it("clamps and undoes PARTICIPANT_UPDATED", () => {
    const edit: EncounterEvent = {
      id: "u", at, t: "PARTICIPANT_UPDATED", participantId: "p-2", changes: { maxHp: 5, ac: 18 },
    };
    const edited = applyEvents(started(), [edit]).participants;
    assert.deepEqual([edited[1].currentHp, edited[1].maxHp, edited[1].ac], [5, 5, 18]);
    assert.deepEqual(edited.map((p) => p.id), ["p-1", "p-2", "p-3"]);
    assert.equal(applyEvents(started(), []).participants[1].currentHp, 9);
  });
});
