import { X } from "lucide-react";
import { Button, Select } from "../../components/ui";
import {
  ABILITY_ABBREV, ABILITY_LABELS, formatMod, getSpellAttackBonus, getSpellSaveDc,
} from "../../lib/engine/pcEngine";
import type { AbilityScores, SpellSlot } from "../../lib/models/types";
import { Block, NumberField, Pips, type SheetProps } from "./Block";

const LEVELS = [1, 2, 3, 4, 5, 6, 7, 8, 9];

export function SpellsPanel({ pc, up }: SheetProps) {
  const sc = pc.spellcasting;
  const dc = getSpellSaveDc(pc);
  const attack = getSpellAttackBonus(pc);
  const nextLevel = LEVELS.find((level) => !sc.spellSlots.some((s) => s.level === level));

  const setSlots = (spellSlots: SpellSlot[]) => up({ spellcasting: { ...sc, spellSlots } });
  const change = (level: number, changes: Partial<SpellSlot>) =>
    setSlots(sc.spellSlots.map((s) => (s.level === level ? { ...s, ...changes } : s)));

  return (
    <Block
      title="Spells"
      addLabel="Add slots"
      onAdd={
        nextLevel
          ? () => setSlots([...sc.spellSlots, { level: nextLevel, total: 2, used: 0 }].sort((a, b) => a.level - b.level))
          : undefined
      }
    >
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <Select
          aria-label="Spellcasting ability"
          value={sc.spellcastingAbility ?? ""}
          onChange={(e) =>
            up({ spellcasting: { ...sc, spellcastingAbility: (e.target.value as keyof AbilityScores) || null } })
          }
          className="w-auto"
        >
          <option value="">No spellcasting</option>
          {(Object.keys(ABILITY_ABBREV) as (keyof AbilityScores)[]).map((ab) => (
            <option key={ab} value={ab}>{ABILITY_LABELS[ab]}</option>
          ))}
        </Select>
        {sc.spellcastingAbility && (
          <>
            <span className="text-muted">Save DC <b className="font-mono text-foreground">{dc ?? "–"}</b></span>
            <span className="text-muted">
              Attack <b className="font-mono text-foreground">{attack === null ? "–" : formatMod(attack)}</b>
            </span>
          </>
        )}
      </div>

      {sc.spellSlots.length > 0 && (
        <ul className="mt-2 divide-y divide-line border-t border-line">
          {sc.spellSlots.map((slot) => (
            <li key={slot.level} className="flex items-center gap-2 py-1">
              <span className="w-14 shrink-0 font-bold">Level {slot.level}</span>
              <span className="min-w-0 flex-1">
                {/* Filled is ready to use. */}
                <Pips
                  label={`Level ${slot.level} slot`}
                  total={slot.total}
                  filled={(i) => i >= slot.used}
                  onPick={(i) => change(slot.level, { used: i < slot.used ? i : i + 1 })}
                />
              </span>
              <span className="text-sm text-muted">of</span>
              <NumberField
                label={`Number of level ${slot.level} slots`}
                min={0}
                max={9}
                value={slot.total}
                onChange={(total) => change(slot.level, { total, used: Math.min(slot.used, total) })}
                className="w-11"
              />
              <Button
                variant="ghost"
                className="px-2"
                aria-label={`Remove level ${slot.level} slots`}
                title="Remove"
                onClick={() => setSlots(sc.spellSlots.filter((s) => s.level !== slot.level))}
              >
                <X size={16} aria-hidden />
              </Button>
            </li>
          ))}
        </ul>
      )}
    </Block>
  );
}
