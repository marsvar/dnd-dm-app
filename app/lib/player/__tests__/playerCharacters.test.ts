import test from "node:test";
import assert from "node:assert/strict";
import { listChoices, rollLogText } from "../playerCharacters.ts";
import type { Pc } from "../../models/types.ts";

const pc = (id: string, pin?: string) =>
  ({ id, name: id, playerName: "", race: "Elf", className: "Bard", level: 2, pin }) as unknown as Pc;
const open = {
  pc_id: "free",
  campaign_id: "c1",
  name: "Free",
  player_name: null,
  race: "Orc",
  class_name: "Monk",
  level: "3",
  visual: null,
  has_pin: true,
};
const members = [
  { id: "1", campaignId: "c1", pcId: "mine" },
  { id: "2", campaignId: "c2", pcId: "elsewhere" },
];

test("listChoices adds open characters of the chosen campaign after the ones on this device", () => {
  const choices = listChoices(
    [pc("mine"), pc("elsewhere")],
    members,
    [open, { ...open, pc_id: "other", campaign_id: "c2" }],
    "c1"
  );
  assert.deepEqual(
    choices.map(({ id, level, hasPin, isOpen }) => ({ id, level, hasPin, isOpen })),
    [
      { id: "mine", level: 2, hasPin: false, isOpen: false },
      { id: "free", level: 3, hasPin: true, isOpen: true },
    ]
  );
});

test("listChoices shows a character once, and lets the database check its PIN", () => {
  const choices = listChoices([pc("mine", "1234")], members, [{ ...open, pc_id: "mine" }], "c1");
  assert.deepEqual(choices.map((c) => [c.id, c.isOpen]), [["mine", true]]);
});

test("rollLogText leaves out the default label", () => {
  assert.equal(rollLogText("Zoe", 17, "Stealth"), "Zoe rolled 17 — Stealth");
  assert.equal(rollLogText("Zoe", 17, "Roll"), "Zoe rolled 17");
});
