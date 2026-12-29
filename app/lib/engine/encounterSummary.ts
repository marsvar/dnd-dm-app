import type { EncounterParticipant, Monster, Pc } from "../models/types";
import {
  estimateChallengeFromDefenses,
  formatTotalChallenge,
  getEncounterDifficultyBreakdown,
  getTotalChallenge,
  type EncounterDifficultyBreakdown,
} from "./selectors.ts";

type Defenses = Pick<EncounterParticipant, "ac" | "maxHp" | "currentHp">;

/** The stat block's challenge, or an estimate for a creature typed in by hand. Null for a PC. */
export function challengeOf(
  p: Pick<EncounterParticipant, "kind" | "refId"> & Defenses,
  monsters: ReadonlyMap<string, Pick<Monster, "challenge">>
): string | null {
  if (p.kind === "pc") return null;
  return (p.refId && monsters.get(p.refId)?.challenge) ||
    estimateChallengeFromDefenses(p.maxHp ?? p.currentHp ?? 1, p.ac ?? 10);
}

export type EncounterSummary = EncounterDifficultyBreakdown & { totalCr: string; partySize: number };

/** How hard the encounter is for the characters that are in it. */
export function summarizeEncounter(
  participants: EncounterParticipant[],
  monsters: ReadonlyMap<string, Pick<Monster, "challenge">>,
  pcs: ReadonlyMap<string, Pick<Pc, "level">>
): EncounterSummary {
  const challenges = participants.flatMap((p) => challengeOf(p, monsters) ?? []);
  const levels = participants.flatMap((p) =>
    p.kind === "pc" && p.refId ? (pcs.get(p.refId)?.level ?? []) : []
  );
  return {
    ...getEncounterDifficultyBreakdown(challenges, levels),
    totalCr: formatTotalChallenge(getTotalChallenge(challenges)),
    partySize: levels.length,
  };
}
