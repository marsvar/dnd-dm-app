// app/encounters/player/AttackPanel.tsx
"use client";
import { useState, type FormEvent } from "react";
import { Plus } from "lucide-react";
import { AttackRoller, type AttackTarget } from "../../components/AttackRoller";
import { Button, FieldLabel, Input } from "../../components/ui";
import { formatDamage, parseDamage, rollsOf, type Attack } from "../../lib/engine/attacks";
import { isDefeated } from "../../lib/engine/participantHelpers";
import { formatMod } from "../../lib/engine/pcEngine";
import { useAppStore } from "../../lib/store/appStore";
import { useStoredValue } from "../../lib/store/useStoredValue";
import type { Encounter, EncounterParticipant } from "../../lib/models/types";

/** Attacks the DM typed in, by creature, so every Thug shares them and a refresh keeps them. */
type ExtraAttacks = Record<string, Attack[]>;
const NO_EXTRAS: ExtraAttacks = {};

interface Props {
  encounter: Encounter;
  attacker: EncounterParticipant;
  /** From the character's weapons or the monster's stat block. */
  attacks: Attack[];
  /** Returns the id of the damage event. */
  onDamage: (participantId: string, amount: number) => string | null;
}

export function AttackPanel({ encounter, attacker, attacks, onDamage }: Props) {
  const { dispatchEncounterEvent } = useAppStore();
  const [extras, setExtras] = useStoredValue("dnd_dm_app_extra_attacks", NO_EXTRAS);
  const creatureKey = attacker.refId ?? attacker.id;
  const own = extras[creatureKey] ?? [];

  const isFoe = (p: EncounterParticipant) => (p.kind === "monster") !== (attacker.kind === "monster");
  const targets: AttackTarget[] = encounter.participants
    .filter((p) => p.id !== attacker.id)
    .sort((a, b) => Number(isFoe(b)) - Number(isFoe(a)) || a.name.localeCompare(b.name))
    .map((p) => ({
      id: p.id,
      name: p.name,
      ac: p.ac,
      detail: `AC ${p.ac ?? "–"}, ${p.currentHp ?? "–"} HP`,
      isDown: isDefeated(p),
    }));

  return (
    <div className="space-y-3">
      <AttackRoller
        attacks={[...attacks, ...own]}
        targets={targets}
        onDamage={onDamage}
        isApplied={(eventId) => encounter.eventLog.some((e) => e.id === eventId)}
        onAttack={(result) => {
          for (const roll of rollsOf(result)) {
            dispatchEncounterEvent(encounter.id, { t: "ROLL_RECORDED", actorId: attacker.id, ...roll });
          }
        }}
        removableIds={own.map((a) => a.id)}
        onRemove={(id) => setExtras({ ...extras, [creatureKey]: own.filter((a) => a.id !== id) })}
      />
      <AddAttack
        startOpen={attacks.length + own.length === 0}
        onAdd={(attack) => setExtras({ ...extras, [creatureKey]: [...own, attack] })}
      />
    </div>
  );
}

function AddAttack({ startOpen, onAdd }: { startOpen: boolean; onAdd: (attack: Attack) => void }) {
  const [isOpen, setIsOpen] = useState(startOpen);
  const [error, setError] = useState<string | null>(null);

  if (!isOpen) {
    return (
      <Button variant="ghost" className="min-h-11 gap-1.5 px-2" onClick={() => setIsOpen(true)}>
        <Plus size={16} aria-hidden /> Add another attack
      </Button>
    );
  }

  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    const text = (name: string) => String(data.get(name) ?? "").trim();
    const damage = parseDamage(text("damage"));
    if (!damage.dice.length && damage.bonus <= 0) {
      setError("Write the damage as dice, for example 1d6+2.");
      return;
    }
    const toHit = text("toHit") === "" ? null : Number(text("toHit"));
    onAdd({
      id: `extra-${Date.now()}`,
      name: text("name") || "Attack",
      toHit,
      damage,
      summary: [toHit !== null && `${formatMod(toHit)} to hit`, formatDamage(damage)].filter(Boolean).join(", "),
    });
    setIsOpen(false);
    setError(null);
  };

  return (
    <form onSubmit={submit} className="space-y-2 rounded-xl border border-black/10 p-2.5">
      <div>
        <FieldLabel htmlFor="extra-name" className="mb-1 normal-case tracking-normal">Attack name</FieldLabel>
        <Input id="extra-name" name="name" autoComplete="off" />
      </div>
      <div className="grid grid-cols-2 gap-2">
        <div>
          <FieldLabel htmlFor="extra-hit" className="mb-1 normal-case tracking-normal">Bonus to hit</FieldLabel>
          <Input id="extra-hit" name="toHit" type="number" placeholder="4" className="font-mono" />
        </div>
        <div>
          <FieldLabel htmlFor="extra-damage" className="mb-1 normal-case tracking-normal">Damage</FieldLabel>
          <Input id="extra-damage" name="damage" placeholder="1d6+2" autoComplete="off" className="font-mono" />
        </div>
      </div>
      {error && <p role="alert" className="text-sm font-semibold text-hp-low">{error}</p>}
      <div className="flex gap-2">
        <Button type="submit" variant="outline" className="min-h-11">Add attack</Button>
        <Button type="button" variant="ghost" className="min-h-11" onClick={() => setIsOpen(false)}>Cancel</Button>
      </div>
    </form>
  );
}
