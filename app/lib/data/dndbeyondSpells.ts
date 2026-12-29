/**
 * dndbeyondSpells.ts
 *
 * Reads spellcasting from a D&D Beyond character: the ability, the slots and the spells.
 * Only facts to roll and cast with are kept, never the description of a spell, because
 * characters may know spells from outside the SRD.
 */
import type { AbilityScores, Spell, SpellSlot, SpellcastingInfo } from "../models/types.ts";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Json = Record<string, any>;

const ABILITY_ID: Record<number, keyof AbilityScores> = {
  1: "str", 2: "dex", 3: "con", 4: "int", 5: "wis", 6: "cha",
};

const TIME_UNIT: Record<number, string> = {
  1: "action", 3: "bonus action", 4: "reaction", 6: "minute", 7: "hour",
};

/** Slots of a full caster by level. Used when D&D Beyond sends no table, and for multiclassing. */
const FULL_CASTER_SLOTS = [
  [2], [3], [4, 2], [4, 3], [4, 3, 2], [4, 3, 3], [4, 3, 3, 1], [4, 3, 3, 2], [4, 3, 3, 3, 1],
  [4, 3, 3, 3, 2], [4, 3, 3, 3, 2, 1], [4, 3, 3, 3, 2, 1], [4, 3, 3, 3, 2, 1, 1], [4, 3, 3, 3, 2, 1, 1],
  [4, 3, 3, 3, 2, 1, 1, 1], [4, 3, 3, 3, 2, 1, 1, 1], [4, 3, 3, 3, 2, 1, 1, 1, 1],
  [4, 3, 3, 3, 3, 1, 1, 1, 1], [4, 3, 3, 3, 3, 2, 1, 1, 1], [4, 3, 3, 3, 3, 2, 2, 1, 1],
];

type Caster = {
  level: number;
  /** Id that the class's spell list refers to. */
  id: number;
  ability: keyof AbilityScores | undefined;
  rules: Json | null;
  isPact: boolean;
};

/** The classes that cast, highest level first. Some only cast through their subclass. */
function readCasters(data: Json): Caster[] {
  return ((data.classes as Json[]) ?? [])
    .flatMap((c) => {
      const source = [c.definition, c.subclassDefinition].find((d) => d?.canCastSpells);
      if (!source) return [];
      return [{
        level: Number(c.level) || 1,
        id: c.id as number,
        ability: ABILITY_ID[source.spellCastingAbilityId ?? c.subclassDefinition?.spellCastingAbilityId],
        rules: (source.spellRules as Json) ?? null,
        isPact: c.definition?.name === "Warlock",
      }];
    })
    .sort((a, b) => b.level - a.level);
}

/** The row for a class level. The table starts at level 0 when it has 21 rows. */
function ownSlots({ rules, level }: Caster): number[] {
  const table = rules?.levelSpellSlots as number[][] | undefined;
  if (!table?.length) return FULL_CASTER_SLOTS[level - 1] ?? [];
  return table[table.length > 20 ? level : level - 1] ?? [];
}

function sharedSlots(casters: Caster[]): number[] {
  if (casters.length === 1) return ownSlots(casters[0]);
  const level = casters.reduce((sum, { rules, level }) => {
    const share = level / (Number(rules?.multiClassSpellSlotDivisor) || 1);
    return sum + (rules?.multiClassSpellSlotRounding === 2 ? Math.ceil(share) : Math.floor(share));
  }, 0);
  return FULL_CASTER_SLOTS[Math.min(20, level) - 1] ?? [];
}

function readSlots(data: Json, casters: Caster[]): SpellSlot[] {
  const totals = new Map<number, number>();
  const add = (row: number[]) =>
    row.forEach((count, i) => count > 0 && totals.set(i + 1, (totals.get(i + 1) ?? 0) + count));

  const shared = casters.filter((c) => !c.isPact);
  if (shared.length) add(sharedSlots(shared));
  casters.filter((c) => c.isPact).forEach((c) => add(ownSlots(c)));

  const usedAt = (level: number) =>
    [...((data.spellSlots as Json[]) ?? []), ...((data.pactMagic as Json[]) ?? [])]
      .filter((s) => s.level === level)
      .reduce((sum, s) => sum + (Number(s.used) || 0), 0);

  return [...totals]
    .sort(([a], [b]) => a - b)
    .map(([level, total]) => ({ level, total, used: Math.min(total, usedAt(level)) }));
}

const diceText = (die: Json | null | undefined): string => {
  if (!die) return "";
  if (die.diceCount && die.diceValue) {
    return `${die.diceCount}d${die.diceValue}${die.fixedValue ? `+${die.fixedValue}` : ""}`;
  }
  return die.fixedValue ? String(die.fixedValue) : "";
};

const isDamage = (mod: Json) => mod.type === "damage";
const isHealingMod = (mod: Json) => mod.type === "bonus" && mod.subType === "hit-points";

/**
 * The parts of the damage that land together. Parts with a restriction are extra cases.
 * Three or more with the same dice are a choice of damage type, so only one of them counts.
 */
function rollParts(mods: Json[]): Json[] {
  const plain = mods.filter((m) => !m.restriction);
  const parts = plain.length ? plain : mods.slice(0, 1);
  const isChoice = parts.length > 2 && new Set(parts.map((m) => diceText(m.die))).size === 1;
  return isChoice ? parts.slice(0, 1) : parts;
}

function readRoll(def: Json, characterLevel: number) {
  const mods = ((def.modifiers as Json[]) ?? []).filter((m) => diceText(m.die) || m.usePrimaryStat);
  const healing = mods.filter(isHealingMod);
  const damage = mods.filter(isDamage);
  const isHealing = damage.length === 0 && healing.length > 0;
  const parts = rollParts(isHealing ? healing : damage);

  const stepsOf = (mod: Json): Json[] =>
    (mod.atHigherLevels?.higherLevelDefinitions as Json[] | undefined)?.length
      ? mod.atHigherLevels.higherLevelDefinitions
      : ((def.atHigherLevels?.higherLevelDefinitions as Json[]) ?? []);
  const grows = def.scaleType === "characterlevel";

  const dice = parts.map((mod) => {
    if (!grows) return diceText(mod.die);
    const reached = stepsOf(mod)
      .filter((s) => Number(s.level) <= characterLevel && diceText(s.dice))
      .sort((a, b) => b.level - a.level)[0];
    return diceText(reached?.dice ?? mod.die);
  });
  const step = def.scaleType === "spellscale"
    ? parts.flatMap(stepsOf).find((s) => diceText(s.dice))
    : undefined;

  return {
    dice: dice.filter(Boolean).join(" + "),
    addsModifier: parts.some((m) => m.usePrimaryStat === true),
    damageType: isHealing ? "" : [...new Set(parts.map((m) => String(m.subType ?? "")))].filter(Boolean).join(" and "),
    isHealing,
    upcastDice: diceText(step?.dice),
    upcastEvery: Number(step?.level) || 1,
  };
}

function readTime(activation: Json | null | undefined): string {
  const unit = TIME_UNIT[activation?.activationType as number];
  if (!unit) return "";
  const count = Number(activation?.activationTime) || 1;
  return `${count} ${unit}${count > 1 ? "s" : ""}`;
}

function readRange(range: Json | null | undefined): string {
  if (!range) return "";
  const reach = range.rangeValue ? `${range.rangeValue} ft.` : String(range.origin ?? "");
  const area = range.aoeValue ? `${range.aoeValue} ft. ${String(range.aoeType ?? "").toLowerCase()}`.trim() : "";
  return [reach, area].filter(Boolean).join(", ");
}

function readSpell(
  raw: Json,
  { prepared, isFree, ability, characterLevel }: {
    prepared: boolean; isFree: boolean; ability?: keyof AbilityScores; characterLevel: number;
  }
): Spell {
  const def = raw.definition as Json;
  return {
    id: `spell-${raw.id ?? def.id}`,
    name: String(def.name),
    level: Number(def.level) || 0,
    time: readTime(raw.activation ?? def.activation),
    range: readRange(raw.range ?? def.range),
    concentration: def.concentration === true,
    ritual: def.ritual === true,
    prepared,
    isFree,
    ability,
    isAttack: def.requiresAttackRoll === true,
    save: def.requiresSavingThrow ? ABILITY_ID[def.saveDcAbilityId] ?? null : null,
    ...readRoll(def, characterLevel),
  };
}

export function mapDndBeyondSpellcasting(data: Json): SpellcastingInfo {
  const casters = readCasters(data);
  const main = casters[0]?.ability ?? null;
  const characterLevel = ((data.classes as Json[]) ?? []).reduce((n, c) => n + (Number(c.level) || 0), 0);
  const spells = new Map<string, Spell>();
  const add = (spell: Spell) => {
    if (spell.ability === main) delete spell.ability;
    const key = `${spell.name}${spell.isFree}`;
    if (!spells.get(key)?.prepared) spells.set(key, spell);
  };

  for (const list of (data.classSpells as Json[]) ?? []) {
    const ability = casters.find((c) => c.id === list.characterClassId)?.ability;
    const known = ((list.spells as Json[]) ?? []).filter((s) => s.definition?.name);
    // Sorcerers and the like mark nothing as prepared. Then every spell they know is ready.
    const prepares = known.some((s) => s.prepared && s.definition.level > 0);
    for (const s of known) {
      const prepared = !prepares || s.definition.level === 0 || s.prepared || s.alwaysPrepared;
      add(readSpell(s, { prepared: Boolean(prepared), isFree: false, ability, characterLevel }));
    }
  }

  for (const source of ["class", "race", "background", "feat"]) {
    for (const s of (data.spells?.[source] as Json[] | null) ?? []) {
      if (!s.definition?.name) continue;
      add(readSpell(s, {
        prepared: true,
        isFree: s.definition.level > 0 && s.usesSpellSlot === false,
        ability: ABILITY_ID[s.spellCastingAbilityId],
        characterLevel,
      }));
    }
  }

  return {
    spellcastingAbility: main,
    spellSlots: readSlots(data, casters),
    spells: [...spells.values()].sort((a, b) => a.level - b.level || a.name.localeCompare(b.name)),
  };
}

/**
 * Spells a class or subclass always has prepared, such as a cleric's domain spells, are
 * not in the character itself. These are the lists to ask D&D Beyond for.
 */
export function alwaysPreparedLists(data: Json): { characterClassId: number; path: string }[] {
  return ((data.classes as Json[]) ?? []).flatMap((c) =>
    [c.definition?.id, c.subclassDefinition?.id].filter(Number.isInteger).map((id) => ({
      characterClassId: c.id as number,
      path: `game-data/always-prepared-spells?classId=${id}&classLevel=${Number(c.level) || 1}`,
    }))
  );
}

export function addAlwaysPrepared(data: Json, characterClassId: number, spells: Json[]) {
  data.classSpells = [
    ...((data.classSpells as Json[]) ?? []),
    { characterClassId, spells: spells.map((s) => ({ ...s, alwaysPrepared: true })) },
  ];
}
