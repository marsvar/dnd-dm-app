/**
 * spells.ts — what a character can cast now, and with which slot. Pure.
 */
import type { AbilityScores, Pc, Spell, SpellSlot } from "../models/types.ts";
import { formatDamage, parseDamage, type Attack, type Damage } from "./attacks.ts";
import { getAbilityMod } from "./pcEngine.ts";

const SAVE_LABEL: Record<keyof AbilityScores, string> = {
  str: "Str", dex: "Dex", con: "Con", int: "Int", wis: "Wis", cha: "Cha",
};

export const spellsOf = (pc: Pc): Spell[] => pc.spellcasting?.spells ?? [];

export const sortSpells = (spells: Spell[]) =>
  [...spells].sort((a, b) => a.level - b.level || a.name.localeCompare(b.name));

/** The bonus to hit and the save DC of one spell, which may use an ability of its own. */
function castingStats(pc: Pc, spell: Spell) {
  const ability = spell.ability ?? pc.spellcasting?.spellcastingAbility;
  const modifier = ability ? getAbilityMod(pc.abilities[ability]) : 0;
  return { modifier, toHit: pc.proficiencyBonus + modifier, dc: 8 + pc.proficiencyBonus + modifier };
}

/**
 * The slot a spell is cast with: the chosen level when it is high enough, otherwise the
 * spell's own level. A warlock has only high slots, so then it is the lowest above it.
 * 0 when the spell needs no slot.
 */
export function slotLevelFor(spell: Spell, slots: SpellSlot[], chosen: number | null): number {
  if (spell.level === 0 || spell.isFree) return 0;
  if (chosen !== null && chosen >= spell.level) return chosen;
  const levels = slots.filter((s) => s.total > 0 && s.level >= spell.level).map((s) => s.level);
  return levels.length ? Math.min(...levels) : spell.level;
}

/** Adds the same dice together, so 1d8 and 2d8 read as 3d8. */
function addDice(base: Damage, extra: Damage, times: number): Damage {
  const dice = base.dice.map((d) => ({ ...d }));
  for (const { count, sides } of extra.dice) {
    const same = dice.find((d) => d.sides === sides);
    if (same) same.count += count * times;
    else dice.push({ count: count * times, sides });
  }
  return { dice, bonus: base.bonus + extra.bonus * times };
}

/** A spell as something to roll, cast with a slot of the given level (0 for no slot). */
export function attackFromSpell(pc: Pc, spell: Spell, slotLevel: number): Attack {
  const { modifier, toHit, dc } = castingStats(pc, spell);
  const base = parseDamage(spell.dice);
  const steps = Math.floor(Math.max(0, slotLevel - spell.level) / Math.max(1, spell.upcastEvery));
  const damage = steps > 0 ? addDice(base, parseDamage(spell.upcastDice), steps) : base;
  if (spell.addsModifier && (damage.dice.length || damage.bonus)) damage.bonus += modifier;

  const save = spell.save ? `DC ${dc} ${SAVE_LABEL[spell.save]}` : undefined;
  const hasRoll = damage.dice.length > 0 || damage.bonus > 0;
  const slot = (pc.spellcasting?.spellSlots ?? []).find((s) => s.level === slotLevel);
  const hasSlot = slotLevel === 0 || (slot !== undefined && slot.used < slot.total);
  return {
    id: spell.id,
    name: spell.name.trim() || "Spell",
    toHit: spell.isAttack ? toHit : null,
    damage,
    summary: [
      spell.isAttack && `${toHit >= 0 ? "+" : ""}${toHit} to hit`,
      save,
      hasRoll && [formatDamage(damage), spell.isHealing ? "healing" : spell.damageType].filter(Boolean).join(" "),
      spell.range,
      spell.time !== "1 action" && spell.time,
      spell.concentration && "concentration",
    ].filter(Boolean).join(", "),
    spell: { level: spell.level, slotLevel, concentration: spell.concentration, save, isHealing: spell.isHealing, hasSlot },
  };
}

/** Cantrips and prepared spells, in the order they are listed in combat. */
export function castableSpells(pc: Pc, chosenSlot: number | null): Attack[] {
  const slots = pc.spellcasting?.spellSlots ?? [];
  return sortSpells(spellsOf(pc).filter((s) => s.prepared || s.level === 0))
    .map((spell) => attackFromSpell(pc, spell, slotLevelFor(spell, slots, chosenSlot)));
}

/** True when spells are the better first choice, as for a wizard but not for a battle cleric. */
export function prefersSpells(pc: Pc): boolean {
  const attacks = spellsOf(pc).filter((s) => s.level === 0 && s.dice);
  if (!attacks.length) return spellsOf(pc).length > 0 && pc.weapons.length === 0;
  const best = Math.max(...attacks.map((s) => castingStats(pc, s).toHit));
  return pc.weapons.every((w) => (w.attackBonus || 0) <= best);
}

/** Spends a slot, or gives it back with -1. Stays between none and all of them. */
export function changeSlotUse(slots: SpellSlot[], level: number, change: 1 | -1): SpellSlot[] {
  return slots.map((s) =>
    s.level === level ? { ...s, used: Math.min(s.total, Math.max(0, s.used + change)) } : s
  );
}
