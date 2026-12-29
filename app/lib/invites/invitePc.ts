import type { Pc } from "../models/types";
import {
  DEFAULT_CURRENCY,
  DEFAULT_DEATH_SAVES,
  DEFAULT_SKILL_PROFICIENCIES,
  DEFAULT_SPELLCASTING,
  getProficiencyBonus,
} from "../engine/pcEngine.ts";

/**
 * Completes a player's submitted character so every screen can render it.
 * The onboarding form only sends name, class, race and level.
 */
export function buildInvitePc(payload: Record<string, unknown>): Omit<Pc, "id"> {
  const input = { ...payload } as Partial<Pc>;
  // Row id, DM PIN and sync mode are not the player's to set.
  delete input.id;
  delete input.pin;
  delete input.persistToCloud;

  const level = Math.min(20, Math.max(1, Math.trunc(Number(input.level)) || 1));
  const maxHp = Number(input.maxHp) > 0 ? Number(input.maxHp) : 8;

  return {
    playerName: "",
    background: "",
    alignment: "",
    experiencePoints: 0,
    ac: 10,
    currentHp: maxHp,
    tempHp: 0,
    hitDice: `${level}d8`,
    passivePerception: 10,
    abilities: { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 },
    proficiencyBonus: getProficiencyBonus(level),
    proficiencyBonusAuto: true,
    saveProficiencies: { str: false, dex: false, con: false, int: false, wis: false, cha: false },
    saveBonuses: { str: 0, dex: 0, con: 0, int: 0, wis: 0, cha: 0 },
    skills: {
      acrobatics: 0, animalHandling: 0, arcana: 0, athletics: 0,
      deception: 0, history: 0, insight: 0, intimidation: 0,
      investigation: 0, medicine: 0, nature: 0, perception: 0,
      performance: 0, persuasion: 0, religion: 0, sleightOfHand: 0,
      stealth: 0, survival: 0,
    },
    skillProficiencies: { ...DEFAULT_SKILL_PROFICIENCIES },
    speed: "30 ft.",
    senses: "",
    proficiencies: "",
    equipment: "",
    resources: [],
    notes: "",
    inspiration: false,
    conditions: [],
    visual: { fallback: "initials" },
    deathSaves: { ...DEFAULT_DEATH_SAVES },
    currency: { ...DEFAULT_CURRENCY },
    features: [],
    spellcasting: { ...DEFAULT_SPELLCASTING },
    weapons: [],
    personalityTraits: "",
    ideals: "",
    bonds: "",
    flaws: "",
    ...input,
    name: String(input.name ?? "").trim() || "Unnamed PC",
    className: String(input.className ?? "").trim() || "Adventurer",
    race: String(input.race ?? "").trim(),
    level,
    maxHp,
  };
}
