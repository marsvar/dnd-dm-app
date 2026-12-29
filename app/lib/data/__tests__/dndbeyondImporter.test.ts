import test from "node:test";
import assert from "node:assert/strict";
import { mapDndBeyondCharacter } from "../dndbeyondImporter.ts";
import { addAlwaysPrepared, alwaysPreparedLists, mapDndBeyondSpellcasting } from "../dndbeyondSpells.ts";

type Json = Record<string, unknown>;

const die = (count: number, sides: number, fixedValue: number | null = null) => ({ diceCount: count, diceValue: sides, fixedValue });
const damage = (subType: string, dice: unknown, steps: unknown[] = [], more: Json = {}) => ({
  type: "damage", subType, die: dice, atHigherLevels: { higherLevelDefinitions: steps }, ...more,
});
const spell = (name: string, level: number, def: Json = {}, raw: Json = {}) => ({
  id: name.length * 100 + level, prepared: false, alwaysPrepared: false, usesSpellSlot: true, ...raw,
  definition: {
    id: 1, name, level, description: "Rules text that must not be stored.",
    activation: { activationTime: 1, activationType: 1 }, range: { origin: "Ranged", rangeValue: 120 },
    requiresAttackRoll: false, requiresSavingThrow: false, modifiers: [], ...def,
  },
});
const table = Array.from({ length: 21 }, (_, level) => (level === 3 ? [4, 2, 0] : level === 2 ? [3, 0, 0] : [0, 0, 0]));
const wizard = (level = 3) => ({
  id: 7, level,
  definition: { id: 8, name: "Wizard", canCastSpells: true, spellCastingAbilityId: 4, spellRules: { levelSpellSlots: table, multiClassSpellSlotDivisor: 1 } },
  subclassDefinition: { id: 9, name: "Evoker", canCastSpells: false },
});
const read = (spells: unknown[], more: Json = {}) =>
  mapDndBeyondSpellcasting({ classes: [wizard()], classSpells: [{ characterClassId: 7, spells }], ...more });

test("an imported wizard gets the ability, the slots with their use, and the spells", () => {
  const pc = mapDndBeyondCharacter({ success: true, data: {
    name: "Mira", classes: [wizard()], spellSlots: [{ level: 1, used: 1, available: 0 }],
    classSpells: [{ characterClassId: 7, spells: [spell("Shield", 1)] }],
  } });
  assert.equal(pc.spellcasting.spellcastingAbility, "int");
  assert.deepEqual(pc.spellcasting.spellSlots, [{ level: 1, total: 4, used: 1 }, { level: 2, total: 2, used: 0 }]);
  assert.deepEqual(pc.spellcasting.spells?.map((s) => s.name), ["Shield"]);
  assert.ok(!JSON.stringify(pc.spellcasting).includes("Rules text"));
});

test("a class without spells gets none", () => {
  const rogue = { id: 1, level: 3, definition: { id: 2, name: "Rogue", canCastSpells: false, spellRules: { levelSpellSlots: table } } };
  assert.deepEqual(mapDndBeyondSpellcasting({ classes: [rogue] }), { spellcastingAbility: null, spellSlots: [], spells: [] });
});

test("dice, save, range and extra dice are read from the spell", () => {
  const [shatter] = read([spell("Shatter", 2, {
    requiresSavingThrow: true, saveDcAbilityId: 3, scaleType: "spellscale",
    range: { origin: "Ranged", rangeValue: 60, aoeType: "Sphere", aoeValue: 10 },
    modifiers: [damage("thunder", die(3, 8), [{ level: 1, dice: die(1, 8) }])],
  })]).spells!;
  assert.deepEqual(
    [shatter.save, shatter.dice, shatter.damageType, shatter.upcastDice, shatter.range],
    ["con", "3d8", "thunder", "1d8", "60 ft., 10 ft. sphere"]
  );
});

test("a cantrip grows with the character", () => {
  const bolt = spell("Fire Bolt", 0, {
    scaleType: "characterlevel", requiresAttackRoll: true,
    modifiers: [damage("fire", die(1, 10), [{ level: 5, dice: die(2, 10) }, { level: 11, dice: die(3, 10) }])],
  });
  assert.equal(read([bolt]).spells![0].dice, "1d10");
  assert.equal(read([bolt], { classes: [wizard(6)] }).spells![0].dice, "2d10");
});

test("a choice of damage types counts once, and parts that land together are added", () => {
  const orb = spell("Orb", 1, { modifiers: ["acid", "cold", "fire"].map((t) => damage(t, die(3, 8))) });
  const strike = spell("Strike", 1, { modifiers: [damage("fire", die(4, 6)), damage("radiant", die(4, 6))] });
  const bell = spell("Bell", 0, { modifiers: [damage("necrotic", die(1, 8)), damage("necrotic", die(1, 12), [], { restriction: "if hurt" })] });
  const dice = Object.fromEntries(read([orb, strike, bell]).spells!.map((s) => [s.name, s.dice]));
  assert.deepEqual(dice, { Orb: "3d8", Strike: "4d6 + 4d6", Bell: "1d8" });
});

test("healing adds the ability modifier", () => {
  const [cure] = read([spell("Cure Wounds", 1, {
    modifiers: [{ type: "bonus", subType: "hit-points", die: die(1, 8), usePrimaryStat: true }],
  })]).spells!;
  assert.deepEqual([cure.isHealing, cure.addsModifier, cure.dice, cure.damageType], [true, true, "1d8", ""]);
});

test("unprepared spells are kept apart, but a class that prepares nothing has them all ready", () => {
  const ready = (spells: unknown[]) => read(spells).spells!.filter((s) => s.prepared).map((s) => s.name);
  assert.deepEqual(ready([spell("Light", 0), spell("Shield", 1, {}, { prepared: true }), spell("Sleep", 1)]), ["Light", "Shield"]);
  assert.deepEqual(ready([spell("Charm", 1), spell("Sleep", 1)]), ["Charm", "Sleep"]);
});

test("a racial spell needs no slot and keeps its own ability", () => {
  const { spells } = read([spell("Detect Magic", 1)], {
    spells: { race: [spell("Detect Magic", 1, {}, { id: 5, usesSpellSlot: false, spellCastingAbilityId: 6 })], feat: null },
  });
  assert.deepEqual(spells!.map((s) => [s.isFree, s.ability]), [[false, undefined], [true, "cha"]]);
});

test("two casting classes share slots, and a warlock's come on top", () => {
  const cleric = { ...wizard(2), id: 10, definition: { ...wizard().definition, name: "Cleric", spellCastingAbilityId: 5 } };
  const warlock = { ...wizard(2), id: 11, definition: { ...wizard().definition, name: "Warlock", spellRules: { levelSpellSlots: Array.from({ length: 21 }, () => [2, 0]) } } };
  const totals = (classes: unknown[]) => mapDndBeyondSpellcasting({ classes }).spellSlots.map((s) => s.total);
  assert.deepEqual(totals([wizard(3), cleric]), [4, 3, 2]);
  assert.deepEqual(totals([wizard(3), warlock]), [6, 2]);
});

test("domain spells are asked for and always prepared", () => {
  const data: Json = { classes: [wizard()], classSpells: [{ characterClassId: 7, spells: [spell("Shield", 1, {}, { prepared: true })] }] };
  assert.deepEqual(alwaysPreparedLists(data).map((l) => l.path), [
    "game-data/always-prepared-spells?classId=8&classLevel=3", "game-data/always-prepared-spells?classId=9&classLevel=3",
  ]);
  addAlwaysPrepared(data, 7, [spell("Bless", 1)]);
  assert.deepEqual(mapDndBeyondSpellcasting(data).spells!.map((s) => [s.name, s.prepared]), [["Bless", true], ["Shield", true]]);
});

test("max HP counts Constitution and per-level bonuses, and an override replaces it", () => {
  const hp = (more: Json) => {
    const pc = mapDndBeyondCharacter({ success: true, data: {
      classes: [wizard()], baseHitPoints: 14, removedHitPoints: 5, stats: [{ id: 3, value: 15 }], ...more,
    } });
    return [pc.maxHp, pc.currentHp];
  };
  assert.deepEqual(hp({}), [20, 15]);
  const tough = { type: "bonus", subType: "hit-points-per-level", value: 2 };
  assert.deepEqual(hp({ modifiers: { feat: [tough] } }), [26, 21]);
  assert.deepEqual(hp({ overrideHitPoints: 30 }), [30, 25]);
});
