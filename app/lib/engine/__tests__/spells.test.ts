import test from "node:test";
import assert from "node:assert/strict";
import { applyEncounterEvent } from "../applyEncounterEvent.ts";
import { formatDamage, parseAttackResult, spellCastEvent, type AttackResult } from "../attacks.ts";
import { syncPcSpellSlot } from "../encounterEdits.ts";
import type { EncounterEvent } from "../encounterEvents.ts";
import { attackFromSpell, castableSpells, changeSlotUse, prefersSpells, slotLevelFor } from "../spells.ts";
import type { Encounter, Pc, Spell } from "../../models/types.ts";

const spell = (changes: Partial<Spell>): Spell => ({
  id: "s", name: "Fireball", level: 3, time: "1 action", range: "150 ft.", concentration: false,
  ritual: false, prepared: true, isFree: false, isAttack: false, save: "dex", dice: "8d6",
  addsModifier: false, damageType: "fire", isHealing: false, upcastDice: "1d6", upcastEvery: 1, ...changes,
});
const bolt = spell({ id: "b", name: "Fire Bolt", level: 0, isAttack: true, save: null, dice: "1d10", upcastDice: "" });
const slots = [{ level: 1, total: 4, used: 4 }, { level: 3, total: 2, used: 1 }];
const pc = {
  id: "pc", proficiencyBonus: 3, abilities: { str: 10, dex: 14, con: 10, int: 18, wis: 12, cha: 8 },
  weapons: [{ attackBonus: 5 }], spellcasting: { spellcastingAbility: "int", spellSlots: slots, spells: [spell({}), bolt] },
} as unknown as Pc;

test("a spell reads its save, bonus to hit and dice from the sheet", () => {
  assert.equal(attackFromSpell(pc, spell({}), 3).summary, "DC 15 Dex, 8d6 fire, 150 ft.");
  assert.equal(attackFromSpell(pc, bolt, 0).toHit, 7);
  assert.equal(attackFromSpell(pc, spell({ ability: "cha" }), 3).spell?.save, "DC 10 Dex");
});

test("a higher slot adds dice, also for spells that grow every second level", () => {
  assert.equal(formatDamage(attackFromSpell(pc, spell({}), 5).damage), "10d6");
  const weapon = spell({ level: 2, dice: "1d8", upcastDice: "1d8", upcastEvery: 2, addsModifier: true });
  assert.equal(formatDamage(attackFromSpell(pc, weapon, 3).damage), "1d8+4");
  assert.equal(formatDamage(attackFromSpell(pc, weapon, 4).damage), "2d8+4");
});

test("the slot is the chosen one if high enough, otherwise the spell's own, and a warlock's is higher", () => {
  assert.equal(slotLevelFor(spell({ level: 1 }), slots, null), 1);
  assert.equal(slotLevelFor(spell({ level: 1 }), slots, 3), 3);
  assert.equal(slotLevelFor(spell({}), slots, 1), 3);
  assert.equal(slotLevelFor(spell({ level: 1 }), [{ level: 3, total: 2, used: 0 }], null), 3);
  assert.equal(slotLevelFor(spell({ isFree: true }), slots, 3), 0);
  assert.equal(slotLevelFor(bolt, slots, 3), 0);
});

test("only cantrips and prepared spells are listed, and an empty level cannot be cast", () => {
  const sheet = { ...pc, spellcasting: { ...pc.spellcasting, spells: [spell({}), bolt, spell({ id: "x", prepared: false }), spell({ id: "y", level: 1 })] } };
  assert.deepEqual(castableSpells(sheet, null).map((a) => [a.id, a.spell?.hasSlot]), [["b", true], ["y", false], ["s", true]]);
  assert.deepEqual(castableSpells({ ...pc, spellcasting: { spellcastingAbility: null, spellSlots: [] } }, null), []);
});

test("spells come first only when they hit at least as well as the weapons", () => {
  assert.equal(prefersSpells(pc), true);
  assert.equal(prefersSpells({ ...pc, weapons: [{ attackBonus: 9 }] } as unknown as Pc), false);
});

test("slot use stays between none and all", () => {
  assert.equal(changeSlotUse(slots, 1, 1)[0].used, 4);
  assert.equal(changeSlotUse([{ level: 1, total: 2, used: 0 }], 1, -1)[0].used, 0);
  assert.equal(changeSlotUse(slots, 3, 1)[1].used, 2);
});

const cast: EncounterEvent = {
  id: "e", at: "", t: "SPELL_CAST", participantId: "p", pcId: "pc", name: "Haste", slotLevel: 3, concentration: true,
};

test("SPELL_CAST starts concentration on the caster only and keeps the order", () => {
  const encounter = { participants: [{ id: "q" }, { id: "p", concentrating: false }] } as unknown as Encounter;
  const next = applyEncounterEvent(encounter, cast);
  assert.deepEqual(next.participants.map((p) => [p.id, Boolean(p.concentrating)]), [["q", false], ["p", true]]);
  assert.equal(applyEncounterEvent(encounter, { ...cast, concentration: false }), encounter);
});

test("a cast spends the slot on the sheet and undo gives it back", () => {
  const spent = syncPcSpellSlot([pc], cast, 1);
  assert.equal(spent[0].spellcasting.spellSlots[1].used, 2);
  assert.deepEqual(syncPcSpellSlot(spent, cast, -1), [pc]);
  assert.equal(syncPcSpellSlot([pc], { ...cast, pcId: undefined }, 1)[0], pc);
});

test("a slot the player already spent is not spent again, but undo gives it back", () => {
  const remote: EncounterEvent = { ...cast, isSpentByPlayer: true };
  const spent = syncPcSpellSlot([pc], cast, 1);
  assert.equal(syncPcSpellSlot(spent, remote, 1), spent);
  assert.deepEqual(syncPcSpellSlot(spent, remote, -1), [pc]);
});

test("a spell without dice survives the trip to the DM, and a repeat is not cast again", () => {
  const shield: AttackResult = {
    mode: "digital", name: "Shield", targetId: null, targetName: null, attack: null, damage: null,
    spell: { slotLevel: 1, concentration: false, isHealing: false }, isRepeat: false,
  };
  const received = parseAttackResult(JSON.parse(JSON.stringify(shield)))!;
  assert.equal(spellCastEvent(received, "p")?.slotLevel, 1);
  assert.equal(spellCastEvent({ ...received, isRepeat: true }, "p"), null);
  assert.equal(parseAttackResult({ ...shield, spell: { slotLevel: 99 } }), null);
});
