"use client";
import { useState } from "react";
import { MonsterPicker } from "../../components/MonsterPicker";
import { ParticipantAvatar } from "../../components/ParticipantAvatar";
import {
  Button, Dialog, DialogClose, DialogContent, DialogTitle, FieldLabel, Input, Select,
} from "../../components/ui";
import { getDexMod } from "../../lib/engine/participantHelpers";
import { suggestUniqueName } from "../../lib/engine/selectors";
import { useAppStore } from "../../lib/store/appStore";
import type { Encounter, EncounterParticipant, Monster } from "../../lib/models/types";

type Source = "monster" | "party" | "custom";
const EMPTY_FORM = { name: "", kind: "npc", initiative: "", ac: "", hp: "" };
const rollD20 = () => Math.floor(Math.random() * 20) + 1;
const toNumber = (value: string) => (value.trim() === "" ? null : Number(value));

interface Props {
  encounter: Encounter;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/** Reinforcements during combat: from the bestiary, the party, or made up on the spot. */
export function AddCombatantDialog({ encounter, open, onOpenChange }: Props) {
  const { dispatchEncounterEvent, state } = useAppStore();
  const [source, setSource] = useState<Source>("monster");
  const [form, setForm] = useState(EMPTY_FORM);

  const add = (participant: Partial<EncounterParticipant> & Pick<EncounterParticipant, "name" | "kind">) => {
    dispatchEncounterEvent(encounter.id, {
      t: "PARTICIPANT_ADDED",
      participant: {
        initiative: null, ac: null, maxHp: null, currentHp: null, tempHp: null,
        conditions: [], notes: "", deathSaves: null,
        ...participant,
      },
    });
    onOpenChange(false);
  };

  const addMonster = (monster: Monster, hp: number) =>
    add({
      name: suggestUniqueName(monster.name, encounter.participants.map((p) => p.name)),
      kind: "monster",
      refId: monster.id,
      initiative: rollD20() + getDexMod(monster.abilities.dex),
      ac: monster.ac, maxHp: hp, currentHp: hp,
      visual: monster.visual,
    });

  const campaignPcIds = new Set(
    state.campaignMembers.filter((m) => m.campaignId === encounter.campaignId).map((m) => m.pcId)
  );
  const present = new Set(encounter.participants.map((p) => p.refId));
  const availablePcs = state.pcs.filter(
    (pc) => !present.has(pc.id) && (!encounter.campaignId || campaignPcIds.has(pc.id))
  );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent maxWidth="2xl" aria-describedby={undefined}>
        <div className="flex items-center justify-between gap-3">
          <DialogTitle>Add combatant</DialogTitle>
          <DialogClose asChild>
            <Button variant="outline">Close</Button>
          </DialogClose>
        </div>

        <div className="my-4 flex gap-2">
          {(["monster", "party", "custom"] as const).map((option) => (
            <Button
              key={option}
              variant={source === option ? "primary" : "outline"}
              aria-pressed={source === option}
              onClick={() => setSource(option)}
              className="capitalize"
            >
              {option}
            </Button>
          ))}
        </div>

        {source === "monster" && (
          <MonsterPicker
            monsters={state.monsters}
            onPickMonster={(monster) => addMonster(monster, monster.hp)}
            onRollAdd={addMonster}
            listClassName="max-h-[24rem]"
          />
        )}

        {source === "party" && (
          <ul className="space-y-1">
            {availablePcs.map((pc) => (
              <li key={pc.id}>
                <button
                  type="button"
                  onClick={() =>
                    add({
                      name: pc.name, kind: "pc", refId: pc.id,
                      ac: pc.ac, maxHp: pc.maxHp, currentHp: pc.currentHp, tempHp: pc.tempHp,
                      conditions: [...pc.conditions], visual: pc.visual,
                      deathSaves: pc.deathSaves ?? null,
                    })
                  }
                  className="flex min-h-11 w-full items-center gap-3 rounded-lg border border-black/10 px-3 py-1.5 text-left hover:border-accent"
                >
                  <ParticipantAvatar name={pc.name} visual={pc.visual} size="sm" />
                  <span className="min-w-0 flex-1 truncate font-semibold">{pc.name}</span>
                  <span className="font-mono text-xs">AC {pc.ac} · HP {pc.currentHp}/{pc.maxHp}</span>
                </button>
              </li>
            ))}
            {!availablePcs.length && (
              <li className="text-sm text-muted">Everyone in the party is already in this combat.</li>
            )}
          </ul>
        )}

        {source === "custom" && (
          <form
            className="space-y-3"
            onSubmit={(event) => {
              event.preventDefault();
              if (!form.name.trim()) return;
              const hp = toNumber(form.hp);
              add({
                name: form.name.trim(),
                kind: form.kind as EncounterParticipant["kind"],
                initiative: toNumber(form.initiative),
                ac: toNumber(form.ac), maxHp: hp, currentHp: hp,
              });
              setForm(EMPTY_FORM);
            }}
          >
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <FieldLabel htmlFor="combatant-name">Name</FieldLabel>
                <Input
                  id="combatant-name" value={form.name} required
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                />
              </div>
              <div>
                <FieldLabel htmlFor="combatant-kind">Type</FieldLabel>
                <Select
                  id="combatant-kind" value={form.kind}
                  onChange={(e) => setForm({ ...form, kind: e.target.value })}
                >
                  <option value="npc">NPC</option>
                  <option value="monster">Monster</option>
                  <option value="pc">PC</option>
                </Select>
              </div>
            </div>
            <div className="grid grid-cols-3 gap-3">
              {(["initiative", "ac", "hp"] as const).map((field) => (
                <div key={field}>
                  <FieldLabel htmlFor={`combatant-${field}`} className="tracking-wide">{field}</FieldLabel>
                  <Input
                    id={`combatant-${field}`} type="number" value={form[field]}
                    min={field === "initiative" ? undefined : 0}
                    onChange={(e) => setForm({ ...form, [field]: e.target.value })}
                  />
                </div>
              ))}
            </div>
            <div className="flex justify-end">
              <Button type="submit">Add to combat</Button>
            </div>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
