import type { DeathSaves, Encounter, EncounterBaseline, Pc } from "../models/types";
import type { EncounterEvent, EncounterEventInput } from "./encounterEvents";
import { applyEncounterEvent } from "./applyEncounterEvent.ts";
import { changeSlotUse } from "./spells.ts";

/** Replays the log on top of the starting snapshot. This is what a reload does. */
export function rebuildEncounterFromEvents(
  baseline: EncounterBaseline,
  eventLog: EncounterEvent[]
): Encounter {
  const projected = eventLog.reduce(applyEncounterEvent, {
    ...baseline,
    eventLog: [],
  });
  return {
    ...projected,
    eventLog,
    eventLogBase: baseline,
  };
}

type EventMeta = { id: string; at: string };

/**
 * Applies an edit made outside a running combat, such as in the builder.
 *
 * Before the first event the edit goes into the starting snapshot. After that it is
 * appended to the log. Changing only the projected participants would look right on
 * screen but disappear on reload, because a reload replays the log on the snapshot.
 */
export function editEncounterParticipants(
  encounter: Encounter,
  baseline: EncounterBaseline,
  input: Extract<
    EncounterEventInput,
    { t: "PARTICIPANT_ADDED" | "PARTICIPANT_REMOVED" | "PARTICIPANT_UPDATED" | "ROUND_SET" }
  >,
  meta: EventMeta
): Encounter {
  const event = { ...input, ...meta } as EncounterEvent;
  if (!encounter.eventLog.length) {
    const edited = applyEncounterEvent({ ...baseline, eventLog: [] }, event);
    const { eventLog: _log, eventLogBase: _base, ...snapshot } = edited;
    void _log;
    void _base;
    return { ...snapshot, eventLog: [], eventLogBase: snapshot };
  }

  // Typing in a field sends one edit per keystroke. Keep them as a single undo step.
  const last = encounter.eventLog[encounter.eventLog.length - 1];
  if (
    event.t === "PARTICIPANT_UPDATED" &&
    last.t === "PARTICIPANT_UPDATED" &&
    last.participantId === event.participantId
  ) {
    const merged: EncounterEvent = { ...event, changes: { ...last.changes, ...event.changes } };
    return rebuildEncounterFromEvents(baseline, [...encounter.eventLog.slice(0, -1), merged]);
  }
  return rebuildEncounterFromEvents(baseline, [...encounter.eventLog, event]);
}

/** Name and location are not part of the combat log, so they change in both places. */
export function editEncounterDetails(
  encounter: Encounter,
  updates: Partial<Pick<Encounter, "name" | "location">>
): Encounter {
  const details = {
    name: updates.name ?? encounter.name,
    location: updates.location !== undefined ? updates.location : encounter.location,
  };
  return {
    ...encounter,
    ...details,
    ...(encounter.eventLogBase
      ? { eventLogBase: { ...encounter.eventLogBase, ...details } }
      : {}),
  };
}

const sameSaves = (a: DeathSaves | null, b: DeathSaves | null) =>
  a === b ||
  (!!a && !!b && a.successes === b.successes && a.failures === b.failures && a.stable === b.stable);

/** Copies death saves that changed in the encounter, also through undo, to the character records. */
export function syncPcDeathSaves(pcs: Pc[], before: Encounter, after: Encounter): Pc[] {
  const changed = new Map<string, DeathSaves>();
  for (const next of after.participants) {
    if (next.kind !== "pc" || !next.refId) continue;
    const previous = before.participants.find((p) => p.id === next.id);
    if (!previous || sameSaves(previous.deathSaves ?? null, next.deathSaves ?? null)) continue;
    changed.set(next.refId, next.deathSaves ?? { successes: 0, failures: 0, stable: false });
  }
  if (changed.size === 0) return pcs;
  return pcs.map((pc) => {
    const deathSaves = changed.get(pc.id);
    return deathSaves ? { ...pc, deathSaves } : pc;
  });
}

/** Spends the slot of a cast spell on the character sheet, or gives it back with -1. */
export function syncPcSpellSlot(pcs: Pc[], event: EncounterEvent | undefined, change: 1 | -1): Pc[] {
  if (event?.t !== "SPELL_CAST" || !event.pcId || event.slotLevel === 0) return pcs;
  if (change === 1 && event.isSpentByPlayer) return pcs;
  return pcs.map((pc) =>
    pc.id === event.pcId
      ? {
          ...pc,
          spellcasting: {
            ...pc.spellcasting,
            spellSlots: changeSlotUse(pc.spellcasting.spellSlots, event.slotLevel, change),
          },
        }
      : pc
  );
}
