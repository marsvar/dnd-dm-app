import type { Encounter, EncounterParticipant } from "../models/types";
import type { EncounterEvent } from "./encounterEvents";
import { isDefeated } from "./participantHelpers.ts";

const getInitiativeOrder = (participants: EncounterParticipant[]) => {
  return [...participants]
    .sort((a, b) => {
      const aInit = a.initiative ?? Number.NEGATIVE_INFINITY;
      const bInit = b.initiative ?? Number.NEGATIVE_INFINITY;
      if (aInit !== bInit) {
        return bInit - aInit;
      }
      return a.name.localeCompare(b.name);
    });
};

const getTurnOrder = (participants: EncounterParticipant[]) =>
  getInitiativeOrder(participants)
    .filter((participant) => !isDefeated(participant))
    .map((participant) => participant.id);

const clampHp = (value: number, maxHp: number | null) => {
  const floor = 0;
  if (maxHp === null || maxHp === undefined) {
    return Math.max(floor, value);
  }
  return Math.min(maxHp, Math.max(floor, value));
};

const applyHpDelta = (participant: EncounterParticipant, delta: number) => {
  const baseCurrent = participant.currentHp ?? participant.maxHp ?? null;
  if (baseCurrent === null || baseCurrent === undefined) {
    return participant;
  }
  const nextCurrent = clampHp(baseCurrent + delta, participant.maxHp);
  return { ...participant, currentHp: nextCurrent };
};

const applyDamage = (participant: EncounterParticipant, amount: number) => {
  if (amount <= 0) {
    return participant;
  }
  const baseTemp = participant.tempHp ?? 0;
  const remaining = Math.max(0, amount - baseTemp);
  const nextTemp = Math.max(0, baseTemp - amount);
  if (remaining <= 0) {
    return { ...participant, tempHp: nextTemp };
  }
  const reduced = applyHpDelta(participant, -remaining);
  return { ...reduced, tempHp: nextTemp };
};

const applyHeal = (participant: EncounterParticipant, amount: number) => {
  const healed = applyHpDelta(participant, amount);
  const isBackUp = (participant.currentHp ?? 1) <= 0 && (healed.currentHp ?? 0) > 0;
  // Regaining hit points ends the death saves, so they start over next time.
  return isBackUp ? { ...healed, deathSaves: null } : healed;
};

export function applyEncounterEvent(
  encounter: Encounter,
  event: EncounterEvent
): Encounter {
  switch (event.t) {
    case "PARTICIPANT_ADDED": {
      const nextParticipant: EncounterParticipant = {
        id: `participant-${event.id}`,
        ...event.participant,
        conditions: event.participant.conditions ?? [],
        tempHp: event.participant.tempHp ?? null,
        deathSaves: event.participant.deathSaves ?? null,
        visual: {
          fallback: "initials",
          ...(event.participant.visual ?? {}),
        },
      };
      const nextParticipants = [...encounter.participants, nextParticipant];
      const nextActiveParticipantId =
        encounter.isRunning && !encounter.activeParticipantId
          ? getTurnOrder(nextParticipants)[0] ?? null
          : encounter.activeParticipantId;
      return {
        ...encounter,
        participants: nextParticipants,
        activeParticipantId: nextActiveParticipantId,
      };
    }
    case "PARTICIPANT_REMOVED": {
      const nextParticipants = encounter.participants.filter(
        (participant) => participant.id !== event.participantId
      );
      const activeRemoved = encounter.activeParticipantId === event.participantId;
      const nextActiveParticipantId = activeRemoved
        ? getTurnOrder(nextParticipants)[0] ?? null
        : encounter.activeParticipantId;
      return {
        ...encounter,
        participants: nextParticipants,
        activeParticipantId: nextActiveParticipantId,
      };
    }
    case "PARTICIPANT_UPDATED": {
      return {
        ...encounter,
        participants: encounter.participants.map((participant) => {
          if (participant.id !== event.participantId) return participant;
          const updated = { ...participant, ...event.changes };
          return {
            ...updated,
            currentHp:
              updated.currentHp === null || updated.currentHp === undefined
                ? null
                : clampHp(updated.currentHp, updated.maxHp),
          };
        }),
      };
    }
    case "COMBAT_STARTED": {
      const order = getTurnOrder(encounter.participants);
      return {
        ...encounter,
        isRunning: true,
        round: Math.max(1, encounter.round || 1),
        activeParticipantId: order[0] ?? null,
      };
    }
    case "COMBAT_STOPPED": {
      return {
        ...encounter,
        isRunning: false,
        activeParticipantId: null,
      };
    }
    case "ROUND_SET": {
      return {
        ...encounter,
        round: Math.max(1, event.value),
      };
    }
    case "TURN_ADVANCED": {
      const order = getTurnOrder(encounter.participants);
      if (!order.length) {
        return { ...encounter, activeParticipantId: null };
      }
      // Step through everyone, so a creature defeated on its own turn still marks
      // where the turn passes on from.
      const everyone = getInitiativeOrder(encounter.participants);
      const currentIndex = everyone.findIndex(
        (participant) => participant.id === encounter.activeParticipantId
      );
      if (currentIndex < 0) {
        return { ...encounter, isRunning: true, activeParticipantId: order[0] };
      }
      let index = currentIndex;
      let nextRound = encounter.round;
      do {
        index += event.direction;
        if (index >= everyone.length) {
          index = 0;
          nextRound += 1;
        } else if (index < 0) {
          index = everyone.length - 1;
          nextRound = Math.max(1, nextRound - 1);
        }
      } while (isDefeated(everyone[index]));
      return {
        ...encounter,
        isRunning: true,
        round: nextRound,
        activeParticipantId: everyone[index].id,
      };
    }
    case "INITIATIVE_SET": {
      return {
        ...encounter,
        participants: encounter.participants.map((participant) =>
          participant.id === event.participantId
            ? { ...participant, initiative: event.value }
            : participant
        ),
      };
    }
    case "DAMAGE_APPLIED": {
      return {
        ...encounter,
        participants: encounter.participants.map((participant) =>
          participant.id === event.participantId
            ? applyDamage(participant, event.amount)
            : participant
        ),
      };
    }
    case "HEAL_APPLIED": {
      return {
        ...encounter,
        participants: encounter.participants.map((participant) =>
          participant.id === event.participantId
            ? applyHeal(participant, event.amount)
            : participant
        ),
      };
    }
    case "TEMP_HP_SET": {
      const nextValue =
        event.value === null || event.value === undefined
          ? null
          : Math.max(0, event.value);
      return {
        ...encounter,
        participants: encounter.participants.map((participant) =>
          participant.id === event.participantId
            ? { ...participant, tempHp: nextValue }
            : participant
        ),
      };
    }
    case "CONDITIONS_SET": {
      return {
        ...encounter,
        participants: encounter.participants.map((participant) =>
          participant.id === event.participantId
            ? { ...participant, conditions: event.value }
            : participant
        ),
      };
    }
    case "NOTES_SET": {
      return {
        ...encounter,
        participants: encounter.participants.map((participant) =>
          participant.id === event.participantId
            ? { ...participant, notes: event.value }
            : participant
        ),
      };
    }
    case "DEATH_SAVES_SET": {
      return {
        ...encounter,
        participants: encounter.participants.map((participant) =>
          participant.id === event.participantId
            ? {
                ...participant,
                deathSaves: {
                  successes: Math.min(3, Math.max(0, event.value.successes)),
                  failures: Math.min(3, Math.max(0, event.value.failures)),
                  stable: event.value.stable,
                },
              }
            : participant
        ),
      };
    }
    case "CONCENTRATION_SET": {
      return {
        ...encounter,
        participants: encounter.participants.map((participant) =>
          participant.id === event.participantId
            ? { ...participant, concentrating: event.value }
            : participant
        ),
      };
    }
    case "SPELL_CAST": {
      // The slot is on the character sheet, so the store spends it.
      if (!event.concentration) return encounter;
      return {
        ...encounter,
        participants: encounter.participants.map((participant) =>
          participant.id === event.participantId
            ? { ...participant, concentrating: true }
            : participant
        ),
      };
    }
    case "COMBAT_MODE_SET": {
      return {
        ...encounter,
        combatMode: event.mode,
      };
    }
    case "ENCOUNTER_COMPLETED": {
      return {
        ...encounter,
        isRunning: false,
        status: "completed" as const,
        activeParticipantId: null,
      };
    }
    case "ROLL_RECORDED": {
      return encounter;
    }
    default: {
      return encounter;
    }
  }
}
