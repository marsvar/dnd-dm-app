import test from "node:test";
import assert from "node:assert/strict";
import {
  attackFormula, attackFromWeapon, attackOutcome, damageDiceFor, damageTotal, formatDamage,
  keptD20, neededToHit, parseAttackResult, parseDamage, parseMonsterAttack, resultOutcome, rollDice,
  rollsOf, splitMonsterActions,
} from "../attacks.ts";
import { seedState } from "../../data/srd.ts";

test("parseDamage reads dice, several terms, and flat bonuses", () => {
  assert.deepEqual(parseDamage("2d6+3"), { dice: [{ count: 2, sides: 6 }], bonus: 3 });
  assert.deepEqual(parseDamage("1d8 - 1 slashing"), { dice: [{ count: 1, sides: 8 }], bonus: -1 });
  assert.deepEqual(parseDamage("1d6+12d4"), {
    dice: [{ count: 1, sides: 6 }, { count: 12, sides: 4 }], bonus: 0,
  });
  assert.deepEqual(parseDamage("d10"), { dice: [{ count: 1, sides: 10 }], bonus: 0 });
  assert.deepEqual(parseDamage("1"), { dice: [], bonus: 1 });
  assert.deepEqual(parseDamage(""), { dice: [], bonus: 0 });
});

test("parseMonsterAttack reads a stat block line and ignores the range", () => {
  const a = parseMonsterAttack("Dagger: +5 to hit, 5 ft. or 20/60 ft., 1d4+3 piercing.", "x")!;
  assert.equal(a.name, "Dagger");
  assert.equal(a.toHit, 5);
  assert.equal(formatDamage(a.damage), "1d4+3");
  const ooze = parseMonsterAttack("Pseudopod: +3 to hit, 5 ft., 1d6+1 bludgeoning plus 2d6 acid.", "x")!;
  assert.equal(formatDamage(ooze.damage), "1d6+2d6+1");
});

test("parseMonsterAttack counts only the first alternative and no save damage", () => {
  const long = parseMonsterAttack(
    "Longsword. Melee Weapon Attack: +5 to hit, reach 5 ft. Hit: 7 (1d8 + 3) slashing damage, or 8 (1d10 + 3) slashing damage if used with two hands.", "x")!;
  assert.equal(formatDamage(long.damage), "1d8+3");
  const bite = parseMonsterAttack("Bite: +4 to hit, 1d4+2 piercing, DC 11 Con save or 2d8 poison.", "x")!;
  assert.equal(formatDamage(bite.damage), "1d4+2");
  const breath = parseMonsterAttack("Breath: DC 14 Con save, 12d6 poison damage, half on a success.", "x")!;
  assert.equal(breath.toHit, null);
  assert.equal(formatDamage(breath.damage), "12d6");
});

test("every SRD action with 'to hit' becomes an attack; the rest stay as text", () => {
  for (const monster of seedState.monsters) {
    const { attacks, other } = splitMonsterActions(monster.actions ?? []);
    assert.ok(other.every((line) => !/to hit/.test(line)), monster.name);
    assert.ok(attacks.every((a) => a.toHit !== null && a.damage.dice.length > 0), monster.name);
  }
});

test("attackFromWeapon joins dice and bonus and survives an empty weapon", () => {
  const base = { id: "w", name: "Mace", attackBonus: -1, damageDice: "1d6", damageBonus: 2, damageType: "bludgeoning", range: "5 ft.", notes: "" };
  const a = attackFromWeapon(base);
  assert.equal(a.summary, "-1 to hit, 5 ft., 1d6+2 bludgeoning");
  assert.equal(attackFromWeapon({ ...base, name: " ", damageDice: "" }).name, "Weapon");
  assert.equal(formatDamage(attackFromWeapon({ ...base, damageDice: "1d8/1d10" }).damage), "1d8+2");
});

test("natural 20 always hits, natural 1 always misses, otherwise AC decides", () => {
  assert.equal(attackOutcome(20, 0, 99), "critical");
  assert.equal(attackOutcome(1, 50, 10), "miss");
  assert.equal(attackOutcome(10, 5, 15), "hit");
  assert.equal(attackOutcome(9, 5, 15), "miss");
  assert.equal(attackOutcome(9, 5, null), "unknown");
  assert.equal(neededToHit(5, 15), 10);
  assert.equal(neededToHit(10, 5), 2);
  assert.equal(neededToHit(2, 30), 20);
});

test("a critical doubles dice but not the bonus, and damage is never negative", () => {
  const damage = parseDamage("1d8+3");
  assert.deepEqual(damageDiceFor(damage, true), [{ count: 2, sides: 8 }]);
  assert.equal(damageTotal(damage, 9), 12);
  assert.equal(damageTotal(parseDamage("1d4-3"), 1), 0);
});

test("advantage keeps the higher d20 and disadvantage the lower", () => {
  assert.equal(keptD20([4, 17], "advantage"), 17);
  assert.equal(keptD20([4, 17], "disadvantage"), 4);
  assert.equal(attackFormula(-1, "normal"), "1d20-1");
  assert.equal(attackFormula(5, "advantage"), "2d20kh1+5");
});

test("rollDice stays within each die", () => {
  const dice = [{ count: 2, sides: 6 }, { count: 1, sides: 4 }];
  assert.deepEqual(rollDice(dice, () => 0).map((d) => d.value), [1, 1, 1]);
  assert.deepEqual(rollDice(dice, () => 0.9999).map((d) => d.value), [6, 6, 4]);
});

const sent = {
  mode: "manual", name: "Mace", targetId: "p1", targetName: "Ogre",
  attack: { formula: "1d20+5", rawRolls: [12], total: 17, d20: 12 },
  damage: { formula: "1d6", rawRolls: [4], total: 4 },
};

test("an attack that was sent reads back unchanged and is judged by AC", () => {
  const result = parseAttackResult(JSON.parse(JSON.stringify(sent)))!;
  assert.deepEqual(result, sent);
  assert.equal(resultOutcome(result, 17), "hit");
  assert.equal(resultOutcome(result, 18), "miss");
  assert.deepEqual(rollsOf(result).map((r) => r.context), ["Mace attack vs Ogre", "Mace damage vs Ogre"]);
});

test("parseAttackResult drops what a tampered browser could send", () => {
  assert.equal(parseAttackResult(null), null);
  assert.equal(parseAttackResult({ ...sent, name: 3 }), null);
  assert.equal(parseAttackResult({ ...sent, attack: { ...sent.attack, d20: 21 }, damage: { total: 1e9 } }), null);
  assert.equal(parseAttackResult({ ...sent, damage: { ...sent.damage, total: -5 } })!.damage!.total, 0);
  assert.equal(parseAttackResult({ ...sent, name: "x".repeat(500) })!.name.length, 80);
});
