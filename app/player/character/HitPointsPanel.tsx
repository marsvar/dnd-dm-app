"use client";

import { useState } from "react";
import { DeathSaveTracker } from "../../components/DeathSaveTracker";
import { Button, ConditionChip, ConditionPicker, Input } from "../../components/ui";
import { SRD_CONDITIONS } from "../../lib/data/srd";
import { Block, NumberField, type SheetProps } from "./Block";

/** Damage, healing, death saves and conditions. */
export function HitPointsPanel({ pc, up, isInCombat }: SheetProps & { isInCombat: boolean }) {
  const [amount, setAmount] = useState("");
  const [isPicking, setIsPicking] = useState(false);

  const change = (kind: "damage" | "heal") => {
    const n = parseInt(amount, 10);
    if (isInCombat || !(n > 0)) return;
    if (kind === "heal") {
      up({
        currentHp: Math.min(pc.maxHp, pc.currentHp + n),
        // Back up from 0: the death saves start over next time.
        ...(pc.currentHp <= 0 && { deathSaves: { successes: 0, failures: 0, stable: false } }),
      });
    } else {
      // Temporary hit points go first.
      const fromTemp = Math.min(pc.tempHp, n);
      up({ tempHp: pc.tempHp - fromTemp, currentHp: Math.max(0, pc.currentHp - (n - fromTemp)) });
    }
    setAmount("");
  };

  return (
    <Block title="Hit points">
      {isInCombat ? (
        <p className="text-muted">Your DM changes your hit points while the fight is on.</p>
      ) : (
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            change("damage");
          }}
        >
          <Input
            type="number"
            min={1}
            aria-label="Amount of damage or healing"
            placeholder="Amount"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            className="min-w-0 font-mono"
          />
          <Button
            type="submit"
            className="min-h-11 bg-[var(--btn-damage-bg)] text-[color:var(--btn-damage-fg)] hover:bg-[var(--btn-damage-bg)] hover:opacity-90"
          >
            Damage
          </Button>
          <Button
            type="button"
            onClick={() => change("heal")}
            className="min-h-11 bg-[var(--btn-heal-bg)] text-[color:var(--btn-heal-fg)] hover:bg-[var(--btn-heal-bg)] hover:opacity-90"
          >
            Heal
          </Button>
        </form>
      )}

      {pc.currentHp === 0 && (
        <div className="mt-2">
          <DeathSaveTracker name={pc.name} value={pc.deathSaves} onChange={(deathSaves) => up({ deathSaves })} />
        </div>
      )}

      <div className="mt-3 grid grid-cols-3 gap-2">
        <label className="text-sm text-muted">
          Temporary
          <NumberField label="Temporary hit points" min={0} value={pc.tempHp} onChange={(tempHp) => up({ tempHp })} />
        </label>
        <label className="text-sm text-muted">
          Maximum
          <NumberField label="Maximum hit points" min={1} value={pc.maxHp} onChange={(maxHp) => up({ maxHp })} />
        </label>
        <label className="text-sm text-muted">
          Hit dice
          <Input
            aria-label="Hit dice"
            placeholder="3d10"
            value={pc.hitDice}
            onChange={(e) => up({ hitDice: e.target.value })}
            className="px-1 text-center font-mono"
          />
        </label>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-line pt-3">
        <span className="mr-1 font-bold">Conditions</span>
        {pc.conditions.length === 0 && <span className="text-muted">None</span>}
        {pc.conditions.map((c) => (
          <ConditionChip
            key={c}
            label={c}
            onRemove={() => up({ conditions: pc.conditions.filter((other) => other !== c) })}
          />
        ))}
        <Button
          variant="outline"
          className="ml-auto px-3 py-1"
          aria-expanded={isPicking}
          onClick={() => setIsPicking((v) => !v)}
        >
          {isPicking ? "Done" : "Change"}
        </Button>
      </div>
      {isPicking && (
        <div className="mt-2">
          <ConditionPicker
            active={pc.conditions}
            conditions={SRD_CONDITIONS}
            onChange={(conditions) => up({ conditions })}
          />
        </div>
      )}
    </Block>
  );
}
