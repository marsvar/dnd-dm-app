import type { Encounter, EncounterBaseline } from "../models/types";
import type { EncounterEvent, EncounterEventInput } from "./encounterEvents";
import { applyEncounterEvent } from "./applyEncounterEvent.ts";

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
