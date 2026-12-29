// app/encounters/player/CombatantFacts.tsx
import type { ReactNode } from "react";
import { ParticipantAvatar } from "../../components/ParticipantAvatar";
import {
  formatMod, getAbilityMod, getPassivePerception, getSaveTotal,
} from "../../lib/engine/pcEngine";
import { castableSpells, spellsOf } from "../../lib/engine/spells";
import type { EncounterParticipant, Monster, Pc } from "../../lib/models/types";

const ABILITIES = ["str", "dex", "con", "int", "wis", "cha"] as const;

export type Source = { pc: Pc | null; monster: Monster | null };

/** The character or stat block behind a combatant. Both are null for an NPC typed in by hand. */
export function sourceOf(p: EncounterParticipant, pcs: Pc[], monsters: Monster[]): Source {
  return {
    pc: (p.kind === "pc" && pcs.find((pc) => pc.id === p.refId)) || null,
    monster: (p.kind === "monster" && monsters.find((m) => m.id === p.refId)) || null,
  };
}

export function CombatantHeading({
  participant: p, source: { pc, monster }, children,
}: {
  participant: EncounterParticipant;
  source: Source;
  children?: ReactNode;
}) {
  return (
    <div className="flex items-center gap-2.5">
      <ParticipantAvatar name={p.name} visual={p.visual} size="md" />
      <div className="min-w-0 flex-1">
        <h2 className="truncate text-xl leading-tight">{p.name}</h2>
        <p className="truncate text-sm leading-tight text-muted">
          {pc ? `${pc.className} ${pc.level}` : monster ? `CR ${monster.challenge}, speed ${monster.speed}` : p.kind.toUpperCase()}
        </p>
      </div>
      {children}
    </div>
  );
}

export function AbilityGrid({ source: { pc, monster } }: { source: Source }) {
  const abilities = (pc ?? monster)?.abilities;
  if (!abilities) return null;
  return (
    <div className="grid grid-cols-6 gap-1 text-center">
      {ABILITIES.map((ability) => (
        <div key={ability} className="rounded-lg bg-surface-strong py-1">
          <div className="text-xs font-bold uppercase text-muted">{ability}</div>
          <div className="font-mono text-base font-bold leading-tight">{formatMod(getAbilityMod(abilities[ability]))}</div>
          {pc && <div className="text-xs text-muted">save {formatMod(getSaveTotal(pc, ability))}</div>}
        </div>
      ))}
    </div>
  );
}

/** Traits, other actions, spells and senses, as short paragraphs. */
export function CombatantFacts({
  source: { pc, monster }, otherActions, hasSpellList = false,
}: {
  source: Source;
  otherActions: string[];
  /** The spells and slots already show above. */
  hasSpellList?: boolean;
}) {
  const slots = pc?.spellcasting?.spellSlots?.filter((slot) => slot.total > 0) ?? [];
  const ability = pc?.spellcasting?.spellcastingAbility;
  const spellMod = pc && ability ? pc.proficiencyBonus + getAbilityMod(pc.abilities[ability]) : null;
  const facts: [string, string | null | undefined | false][] = [
    ["Spells", spellMod !== null && `save DC ${8 + spellMod}, attack ${formatMod(spellMod)}`],
    ["Prepared", !hasSpellList && pc && castableSpells(pc, null).map((s) => s.name).join(", ")],
    ["Slots left", !(hasSpellList && pc && spellsOf(pc).length) && slots.map((slot) => `level ${slot.level}: ${slot.total - slot.used} of ${slot.total}`).join(", ")],
    ["Resources", pc?.resources.join(", ")],
    ["Passive perception", pc && String(getPassivePerception(pc))],
    ["Senses", monster?.senses],
    ["Languages", monster?.languages],
  ];
  return (
    <div className="space-y-1.5 text-base leading-snug">
      {[...otherActions, ...(monster?.traits ?? [])].map((text, i) => <p key={i}>{text}</p>)}
      {facts.map(([label, text]) => text && (
        <p key={label}><b>{label}</b> {text}</p>
      ))}
    </div>
  );
}
