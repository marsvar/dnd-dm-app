import { useState } from "react";
import { Pencil, X } from "lucide-react";
import { Button, Checkbox, Input, Select, cn } from "./ui";
import {
  ABILITY_ABBREV, ABILITY_LABELS, formatMod, getSpellAttackBonus, getSpellSaveDc,
} from "../lib/engine/pcEngine";
import { attackFromSpell, sortSpells, spellsOf } from "../lib/engine/spells";
import type { AbilityScores, Spell, SpellSlot } from "../lib/models/types";
import { NumberField, Pips, type SheetProps } from "../player/character/Block";

const LEVELS = [1, 2, 3, 4, 5, 6, 7, 8, 9];
const ABILITIES = Object.keys(ABILITY_ABBREV) as (keyof AbilityScores)[];

/** Adds a row of slots at the first free level. Undefined when every level is there. */
export function addSlots({ pc, up }: SheetProps): (() => void) | undefined {
  const sc = pc.spellcasting;
  const level = LEVELS.find((l) => !sc.spellSlots.some((s) => s.level === l));
  if (!level) return undefined;
  const spellSlots = [...sc.spellSlots, { level, total: 2, used: 0 }].sort((a, b) => a.level - b.level);
  return () => up({ spellcasting: { ...sc, spellSlots } });
}

/** The spellcasting ability with its numbers, and the slots. */
export function SpellSlots({ pc, up }: SheetProps) {
  const sc = pc.spellcasting;
  const dc = getSpellSaveDc(pc);
  const attack = getSpellAttackBonus(pc);

  const setSlots = (spellSlots: SpellSlot[]) => up({ spellcasting: { ...sc, spellSlots } });
  const change = (level: number, changes: Partial<SpellSlot>) =>
    setSlots(sc.spellSlots.map((s) => (s.level === level ? { ...s, ...changes } : s)));

  return (
    <div>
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
          {ABILITIES.map((ab) => (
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
    </div>
  );
}

/** The spells by level. One line each, with the fields behind Edit. */
export function SpellList({ pc, up }: SheetProps) {
  const [editId, setEditId] = useState<string | null>(null);
  const spells = sortSpells(spellsOf(pc));
  const setSpells = (next: Spell[]) => up({ spellcasting: { ...pc.spellcasting, spells: next } });
  const change = (id: string, changes: Partial<Spell>) =>
    setSpells(spellsOf(pc).map((s) => (s.id === id ? { ...s, ...changes } : s)));

  const add = () => {
    const id = `spell-new-${Date.now()}`;
    setSpells([...spellsOf(pc), {
      id, name: "", level: 0, time: "1 action", range: "60 ft.", concentration: false, ritual: false,
      prepared: true, isFree: false, isAttack: false, save: null, dice: "", addsModifier: false,
      damageType: "", isHealing: false, upcastDice: "", upcastEvery: 1,
    }]);
    setEditId(id);
  };

  return (
    <div>
      {spells.length === 0 && (
        <p className="text-muted">No spells yet. Import or sync from D&amp;D Beyond, or add them here.</p>
      )}
      <ul className="divide-y divide-line">
        {spells.map((spell) => {
          const name = spell.name || "spell";
          const isOpen = editId === spell.id;
          return (
            <li key={spell.id} className="py-1.5 first:pt-0">
              <div className="flex items-center gap-2">
                <span className="w-4 shrink-0 text-center font-mono font-bold text-accent" title={spell.level ? `Level ${spell.level}` : "Cantrip"}>
                  {spell.level || "C"}
                </span>
                <span className="min-w-0 flex-1">
                  <span className={cn("block truncate font-bold leading-tight", !spell.prepared && spell.level > 0 && "text-muted")}>
                    {spell.name || "New spell"}
                  </span>
                  <span className="block text-sm leading-tight text-muted">
                    {[attackFromSpell(pc, spell, spell.isFree ? 0 : spell.level).summary, spell.ritual && "ritual", spell.isFree && "no slot"]
                      .filter(Boolean).join(", ")}
                  </span>
                </span>
                {spell.level > 0 && (
                  <label className="flex min-h-9 shrink-0 cursor-pointer items-center gap-1.5 text-sm text-muted">
                    <Checkbox
                      checked={spell.prepared}
                      aria-label={`${name} is prepared`}
                      onChange={(e) => change(spell.id, { prepared: e.target.checked })}
                    />
                    Prepared
                  </label>
                )}
                <Button
                  variant="ghost"
                  className="shrink-0 px-2"
                  aria-expanded={isOpen}
                  aria-label={isOpen ? `Close ${name}` : `Edit ${name}`}
                  title={isOpen ? "Close" : "Edit"}
                  onClick={() => setEditId(isOpen ? null : spell.id)}
                >
                  {isOpen ? <X size={16} aria-hidden /> : <Pencil size={16} aria-hidden />}
                </Button>
              </div>
              {isOpen && (
                <SpellFields
                  spell={spell}
                  onChange={(changes) => change(spell.id, changes)}
                  onRemove={() => setSpells(spellsOf(pc).filter((s) => s.id !== spell.id))}
                />
              )}
            </li>
          );
        })}
      </ul>
      <Button variant="outline" className="mt-2 px-3 py-1" onClick={add}>Add spell</Button>
    </div>
  );
}

function SpellFields({
  spell, onChange, onRemove,
}: {
  spell: Spell;
  onChange: (changes: Partial<Spell>) => void;
  onRemove: () => void;
}) {
  const text = (label: string, key: "name" | "time" | "range" | "dice" | "damageType" | "upcastDice", placeholder: string) => (
    <label className="min-w-0">
      {label}
      <Input value={spell[key]} placeholder={placeholder} onChange={(e) => onChange({ [key]: e.target.value })} />
    </label>
  );
  const flag = (label: string, key: "isAttack" | "isHealing" | "addsModifier" | "concentration" | "isFree") => (
    <label className="flex min-h-9 cursor-pointer items-center gap-1.5">
      <Checkbox checked={spell[key]} onChange={(e) => onChange({ [key]: e.target.checked })} />
      {label}
    </label>
  );
  return (
    <div className="mt-2 space-y-2 rounded-lg bg-surface-strong p-2.5 text-sm text-muted">
      <div className="grid grid-cols-2 gap-2">
        {text("Name", "name", "Spell")}
        <label className="min-w-0">
          Level
          <Select value={spell.level} onChange={(e) => onChange({ level: Number(e.target.value) })}>
            <option value={0}>Cantrip</option>
            {LEVELS.map((level) => <option key={level} value={level}>Level {level}</option>)}
          </Select>
        </label>
        {text("Damage or healing dice", "dice", "8d6")}
        {text("Damage type", "damageType", "fire")}
        <label className="min-w-0">
          Save
          <Select
            value={spell.save ?? ""}
            onChange={(e) => onChange({ save: (e.target.value as keyof AbilityScores) || null })}
          >
            <option value="">No save</option>
            {ABILITIES.map((ab) => <option key={ab} value={ab}>{ABILITY_LABELS[ab]}</option>)}
          </Select>
        </label>
        {text("Extra dice per higher slot", "upcastDice", "1d6")}
        {text("Casting time", "time", "1 action")}
        {text("Range", "range", "120 ft.")}
      </div>
      <div className="flex flex-wrap items-center gap-x-4">
        {flag("Attack roll", "isAttack")}
        {flag("Healing", "isHealing")}
        {flag("Add ability modifier", "addsModifier")}
        {flag("Concentration", "concentration")}
        {flag("Uses no slot", "isFree")}
        <Button variant="outline" className="ml-auto px-3 py-1" onClick={onRemove}>Remove spell</Button>
      </div>
    </div>
  );
}
