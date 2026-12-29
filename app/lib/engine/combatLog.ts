import type { Encounter } from "../models/types.ts";
import { applyEncounterEvent } from "./applyEncounterEvent.ts";
import type { EncounterEvent } from "./encounterEvents.ts";
import { rebuildEncounterFromEvents } from "./encounterEdits.ts";
import { isDefeated } from "./participantHelpers.ts";

export type CombatLogLine = { id: string; round: number; text: string };

/** What an event did, read against the encounter just before and after it. Null for bookkeeping. */
function describe(event: EncounterEvent, before: Encounter, after: Encounter): string | null {
  const find = (encounter: Encounter, id: string) => encounter.participants.find((p) => p.id === id);
  const id = "participantId" in event ? event.participantId : null;
  const was = id ? find(before, id) : undefined;
  const is = id ? find(after, id) : undefined;
  const name = is?.name ?? was?.name ?? "Someone";

  switch (event.t) {
    case "DAMAGE_APPLIED": {
      const isDown = is?.currentHp === 0 && was?.currentHp !== 0;
      return `${name} took ${event.amount} damage${isDown ? " and is down" : ""}`;
    }
    case "HEAL_APPLIED":
      return `${name} regained ${event.amount} HP`;
    case "TEMP_HP_SET":
      return event.value ? `${name} has ${event.value} temp HP` : `${name} has no temp HP`;
    case "CONDITIONS_SET": {
      const added = event.value.filter((c) => !was?.conditions.includes(c));
      const removed = (was?.conditions ?? []).filter((c) => !event.value.includes(c));
      const parts = [
        added.length > 0 && `is ${added.join(", ").toLowerCase()}`,
        removed.length > 0 && `is no longer ${removed.join(", ").toLowerCase()}`,
      ].filter(Boolean);
      return parts.length ? `${name} ${parts.join(" and ")}` : null;
    }
    case "CONCENTRATION_SET":
      return `${name} ${event.value ? "is concentrating" : "stopped concentrating"}`;
    case "SPELL_CAST":
      return `${name} cast ${event.name}${event.slotLevel ? ` with a level ${event.slotLevel} slot` : ""}`;
    case "DEATH_SAVES_SET": {
      const { successes, failures } = event.value;
      if (is && isDefeated(is)) return `${name} died`;
      return `${name}: ${successes} death saves, ${failures} failed`;
    }
    case "PARTICIPANT_ADDED":
      return `${event.participant.name} joined`;
    case "PARTICIPANT_REMOVED":
      return `${name} left`;
    case "ROLL_RECORDED": {
      const actor = event.actorId
        ? after.participants.find((p) => p.id === event.actorId || p.refId === event.actorId)?.name
        : null;
      return `${actor ? `${actor}: ` : ""}${event.context}, ${event.total}`;
    }
    default:
      return null;
  }
}

/** The latest things that happened, newest first, with the round they happened in. */
export function recentCombatLog(encounter: Encounter, limit: number): CombatLogLine[] {
  if (!encounter.eventLogBase) return [];
  const lines: CombatLogLine[] = [];
  let current = rebuildEncounterFromEvents(encounter.eventLogBase, []);
  for (const event of encounter.eventLog) {
    const next = applyEncounterEvent(current, event);
    const text = describe(event, current, next);
    if (text) lines.push({ id: event.id, round: current.round, text });
    current = next;
  }
  return lines.slice(-limit).reverse();
}
