/**
 * attacks.ts — attacks as data: read them from weapons and monster stat blocks,
 * work out what to roll, and judge the result. Pure; the caller supplies the dice.
 */
import type { Weapon } from "../models/types.ts";

export type DiceTerm = { count: number; sides: number };

export type Damage = { dice: DiceTerm[]; bonus: number };

export type Attack = {
  id: string;
  name: string;
  /** Null when the action has no attack roll, only damage. */
  toHit: number | null;
  damage: Damage;
  /** Range, damage type and riders, as the DM or player would read them. */
  summary: string;
  /** Set for spells. */
  spell?: SpellCast & { level: number; hasSlot: boolean };
};

export type SpellCast = {
  /** 0 when no slot is used. */
  slotLevel: number;
  concentration: boolean;
  /** What the target must roll, e.g. "DC 15 Dex". */
  save?: string;
  isHealing: boolean;
};

/** False for spells such as Shield, which are cast without any dice. */
export const hasRoll = ({ toHit, damage }: Attack) =>
  toHit !== null || damage.dice.length > 0 || damage.bonus > 0;

export type RollStyle = "normal" | "advantage" | "disadvantage";

export type AttackOutcome = "critical" | "hit" | "miss" | "unknown";

const signed = (n: number) => (n >= 0 ? `+${n}` : `${n}`);

/** "2d6 + 1d4 - 1" → dice and flat bonus. Words around the terms are ignored. */
export function parseDamage(text: string): Damage {
  const dice: DiceTerm[] = [];
  let bonus = 0;
  for (const m of text.matchAll(/(\d*)d(\d+)|([+-]?)\s*(\d+)(?![\dd])/gi)) {
    if (m[2]) {
      const count = Math.min(100, Number(m[1] || 1));
      const sides = Number(m[2]);
      if (count > 0 && sides > 0) dice.push({ count, sides });
    } else if (m[4]) {
      bonus += (m[3] === "-" ? -1 : 1) * Number(m[4]);
    }
  }
  return { dice, bonus };
}

export const formatDice = (dice: DiceTerm[]) =>
  dice.map((d) => `${d.count}d${d.sides}`).join(" + ");

/** "2d6+3" style formula, as stored on a recorded roll. */
export function formatDamage({ dice, bonus }: Damage): string {
  const terms = dice.map((d) => `${d.count}d${d.sides}`).join("+");
  if (!terms) return `${bonus}`;
  return bonus ? `${terms}${signed(bonus)}` : terms;
}

export function attackFromWeapon(weapon: Weapon): Attack {
  // "1d8 (1d10)" and "1d8/1d10" are one-handed or two-handed, not both at once.
  const parsed = parseDamage((weapon.damageDice ?? "").split(/[(/]|\bor\b/)[0]);
  const damage = { dice: parsed.dice, bonus: parsed.bonus + (weapon.damageBonus || 0) };
  const damageText = [formatDamage(damage), weapon.damageType].filter(Boolean).join(" ");
  return {
    id: weapon.id,
    name: weapon.name.trim() || "Weapon",
    toHit: weapon.attackBonus || 0,
    damage,
    summary: [`${signed(weapon.attackBonus || 0)} to hit`, weapon.range, damageText, weapon.notes]
      .filter(Boolean)
      .join(", "),
  };
}

/**
 * Reads one line of a stat block, such as
 * "Pseudopod: +3 to hit, 5 ft., 1d6+1 bludgeoning plus 2d6 acid."
 * Returns null for lines without damage dice, such as Multiattack.
 */
export function parseMonsterAttack(line: string, id: string): Attack | null {
  const named = line.match(/^([^:.]+)[:.]\s*([\s\S]+)$/);
  if (!named) return null;
  const [, name, body] = named;
  const hit = body.match(/([+-]\s*\d+)\s+to hit/i);
  if (!hit && !/damage|\bDC\b/i.test(body)) return null;

  // Only what lands on a plain hit: stop at an alternative or a saving throw.
  const firstDie = body.search(/\d+d\d+/i);
  if (firstDie < 0) return null;
  const tail = body.slice(firstDie).split(/\bor\b|\bDC\b/)[0];
  const damage: Damage = { dice: [], bonus: 0 };
  for (const m of tail.matchAll(/\d+d\d+(?:\s*[+-]\s*\d+(?![\dd]))?/gi)) {
    const part = parseDamage(m[0]);
    damage.dice.push(...part.dice);
    damage.bonus += part.bonus;
  }
  return {
    id,
    name: name.trim(),
    toHit: hit ? Number(hit[1].replace(/\s/g, "")) : null,
    damage,
    summary: body.replace(/\.$/, ""),
  };
}

/** Splits a stat block's actions into attacks to roll and lines to read. */
export function splitMonsterActions(actions: string[]): { attacks: Attack[]; other: string[] } {
  const attacks: Attack[] = [];
  const other: string[] = [];
  actions.forEach((line, i) => {
    const attack = parseMonsterAttack(line, `action-${i}`);
    if (attack) attacks.push(attack);
    else other.push(line);
  });
  return { attacks, other };
}

/** A critical hit rolls every damage die twice. The bonus counts once. */
export const damageDiceFor = (damage: Damage, critical: boolean): DiceTerm[] =>
  critical ? damage.dice.map((d) => ({ ...d, count: d.count * 2 })) : damage.dice;

export const damageTotal = (damage: Damage, diceSum: number) =>
  Math.max(0, diceSum + damage.bonus);

export const diceRange = (dice: DiceTerm[]) => ({
  min: dice.reduce((n, d) => n + d.count, 0),
  max: dice.reduce((n, d) => n + d.count * d.sides, 0),
});

export const keptD20 = (rolls: number[], style: RollStyle) =>
  style === "disadvantage" ? Math.min(...rolls) : Math.max(...rolls);

export function attackOutcome(d20: number, toHit: number, ac: number | null): AttackOutcome {
  if (d20 === 20) return "critical";
  if (d20 === 1) return "miss";
  if (ac === null) return "unknown";
  return d20 + toHit >= ac ? "hit" : "miss";
}

/** Lowest d20 that hits. 20 always hits and 1 always misses. */
export const neededToHit = (toHit: number, ac: number) =>
  Math.min(20, Math.max(2, ac - toHit));

export const attackFormula = (toHit: number, style: RollStyle) => {
  const die = style === "normal" ? "1d20" : style === "advantage" ? "2d20kh1" : "2d20kl1";
  return `${die}${signed(toHit)}`;
};

export type RolledDie = { sides: number; value: number };

export const rollDice = (dice: DiceTerm[], random: () => number): RolledDie[] =>
  dice.flatMap((d) =>
    Array.from({ length: d.count }, () => ({
      sides: d.sides,
      value: Math.floor(random() * d.sides) + 1,
    }))
  );

export type DiceResult = { formula: string; rawRolls: number[]; total: number };

/** One attack as it was rolled, before anyone decides what it does to the target. */
export type AttackResult = {
  mode: "digital" | "manual";
  name: string;
  targetId: string | null;
  targetName: string | null;
  /** `d20` is the die that counts, so a natural 1 or 20 can be told apart. */
  attack: (DiceResult & { d20: number }) | null;
  damage: DiceResult | null;
  /** Set for spells. For healing, `damage` is the hit points regained. */
  spell?: SpellCast;
  /** Another roll of a spell already cast, such as the next ray. It uses no new slot. */
  isRepeat?: boolean;
};

/** The attack and damage rolls as separate entries for the combat log. */
export function rollsOf(result: AttackResult) {
  const { mode, name, targetName, attack, damage, spell } = result;
  const entry = (what: string, { formula, rawRolls, total }: DiceResult) => ({
    mode, formula, rawRolls, total,
    context: `${name} ${what}${targetName ? ` vs ${targetName}` : ""}`,
  });
  return [
    ...(attack ? [entry("attack", attack)] : []),
    ...(damage ? [entry(spell?.isHealing ? "healing" : "damage", damage)] : []),
  ];
}

/**
 * The event for a spell that was just cast, or null when the rolls say enough on their own:
 * more rolls of the same cast, and cantrips with dice.
 */
export function spellCastEvent(result: AttackResult, participantId: string, pcId?: string) {
  const { spell, isRepeat, name, attack, damage } = result;
  if (!spell || isRepeat) return null;
  if (!spell.slotLevel && !spell.concentration && (attack || damage)) return null;
  const { slotLevel, concentration } = spell;
  return { t: "SPELL_CAST" as const, participantId, name, slotLevel, concentration, pcId };
}

/** Judges a finished attack against the target's AC. */
export const resultOutcome = ({ attack }: AttackResult, ac: number | null): AttackOutcome =>
  attack ? attackOutcome(attack.d20, attack.total - attack.d20, ac) : "unknown";

/**
 * Reads an attack another player's browser sent. It is outside our control, so anything
 * malformed is dropped and lengths and numbers are kept within reason.
 */
export function parseAttackResult(value: unknown): AttackResult | null {
  if (!value || typeof value !== "object") return null;
  const v = value as Record<string, unknown>;
  const text = (x: unknown) => (typeof x === "string" && x ? x.slice(0, 80) : null);
  const dice = (x: unknown): DiceResult | null => {
    if (!x || typeof x !== "object") return null;
    const { formula, rawRolls, total } = x as Record<string, unknown>;
    if (!Number.isInteger(total) || Math.abs(total as number) > 999) return null;
    return {
      formula: text(formula) ?? "",
      rawRolls: Array.isArray(rawRolls) ? rawRolls.filter((n) => Number.isInteger(n)).slice(0, 100) : [],
      total: total as number,
    };
  };
  const name = text(v.name);
  const d20 = (v.attack as { d20?: unknown } | null)?.d20;
  const roll = dice(v.attack);
  const attack =
    roll && Number.isInteger(d20) && (d20 as number) >= 1 && (d20 as number) <= 20
      ? { ...roll, d20: d20 as number }
      : null;
  const damage = dice(v.damage);
  const spell = readSpellCast(v.spell);
  if (!name || (!attack && !damage && !spell)) return null;
  return {
    mode: v.mode === "manual" ? "manual" : "digital",
    name,
    targetId: text(v.targetId),
    targetName: text(v.targetName),
    attack,
    damage: damage && { ...damage, total: Math.max(0, damage.total) },
    ...(spell && { spell, isRepeat: v.isRepeat === true }),
  };
}

function readSpellCast(value: unknown): SpellCast | null {
  if (!value || typeof value !== "object") return null;
  const { slotLevel, concentration, save, isHealing } = value as Record<string, unknown>;
  if (!Number.isInteger(slotLevel) || (slotLevel as number) < 0 || (slotLevel as number) > 9) return null;
  return {
    slotLevel: slotLevel as number,
    concentration: concentration === true,
    save: typeof save === "string" ? save.slice(0, 20) : undefined,
    isHealing: isHealing === true,
  };
}
