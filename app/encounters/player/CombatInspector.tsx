// app/encounters/player/CombatInspector.tsx
"use client";
import { useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import { Button, ConditionPicker, FieldLabel, HpBar, Input, Textarea } from "../../components/ui";
import { DeathSaveTracker } from "../../components/DeathSaveTracker";
import { ParticipantAvatar } from "../../components/ParticipantAvatar";
import { useAppStore } from "../../lib/store/appStore";
import { attackFromWeapon, splitMonsterActions } from "../../lib/engine/attacks";
import { isDefeated, resolveParticipantSource } from "../../lib/engine/participantHelpers";
import {
  formatMod, getAbilityMod, getPassivePerception, getSaveTotal,
} from "../../lib/engine/pcEngine";
import { SRD_CONDITIONS } from "../../lib/data/srd";
import { AttackPanel } from "./AttackPanel";
import type { Encounter, EncounterParticipant, Monster, Pc } from "../../lib/models/types";

const ABILITIES = ["str", "dex", "con", "int", "wis", "cha"] as const;

interface Props {
  encounter: Encounter;
  pinnedId: string | null;
  onUnpin: () => void;
  onDamage: (participantId: string, amount: number) => string | null;
}

export function CombatInspector({ encounter, pinnedId, onUnpin, onDamage }: Props) {
  const participantId = pinnedId ?? encounter.activeParticipantId;
  const participant = encounter.participants.find((p) => p.id === participantId);

  if (!participant) {
    return (
      <p className="p-4 text-sm text-combat-fg-muted">
        Select a portrait in the list to see details.
      </p>
    );
  }
  // The key gives each participant fresh fields, so nothing typed carries over.
  return (
    <ParticipantDetails
      key={participant.id}
      encounter={encounter}
      participant={participant}
      isPinned={pinnedId !== null}
      onUnpin={onUnpin}
      onDamage={onDamage}
    />
  );
}

function ParticipantDetails({
  encounter, participant: p, isPinned, onUnpin, onDamage,
}: {
  encounter: Encounter;
  participant: EncounterParticipant;
  isPinned: boolean;
  onUnpin: () => void;
  onDamage: (participantId: string, amount: number) => string | null;
}) {
  const { dispatchEncounterEvent, removeEncounterParticipant, state } = useAppStore();
  const source = resolveParticipantSource(p, state.pcs, state.monsters);
  const pc = source && p.kind === "pc" ? (source as Pc) : null;
  const monster = source && p.kind === "monster" ? (source as Monster) : null;
  const actions = splitMonsterActions(monster?.actions ?? []);
  const attacks = pc ? pc.weapons.map(attackFromWeapon) : actions.attacks;
  const isActive = p.id === encounter.activeParticipantId;

  const dispatch = (event: Parameters<typeof dispatchEncounterEvent>[1]) =>
    dispatchEncounterEvent(encounter.id, event);

  return (
    <div className="h-full overflow-y-auto bg-combat-surface text-combat-fg">
      <div className="sticky top-0 z-10 flex items-center gap-3 border-b border-combat-border bg-combat-surface px-4 py-3">
        <ParticipantAvatar name={p.name} visual={p.visual} size="md" />
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-lg">{p.name}</h2>
          <p className="text-sm text-combat-fg-muted">
            {pc ? `${pc.className} ${pc.level}` : monster ? `CR ${monster.challenge}` : p.kind.toUpperCase()}
            {isActive && " · has the turn"}
          </p>
        </div>
        {isPinned && (
          <Button variant="ghost" onClick={onUnpin} className="shrink-0 gap-1 px-2">
            <X size={14} aria-hidden /> Close
          </Button>
        )}
      </div>

      <Section>
        <div className="mb-2 flex items-baseline justify-between gap-2 font-mono">
          <span className="text-3xl font-bold">
            {p.currentHp ?? "–"}
            <span className="text-lg font-normal text-combat-fg-muted"> / {p.maxHp ?? "–"} HP</span>
          </span>
          <span>AC <b>{p.ac ?? "–"}</b></span>
        </div>
        <HpBar current={p.currentHp ?? 0} max={p.maxHp ?? 0} tempHp={p.tempHp} />
        {p.kind === "pc" && p.currentHp !== null && p.currentHp <= 0 && (
          <div className="mt-2">
            <DeathSaveTracker
              name={p.name}
              value={p.deathSaves}
              onChange={(value) =>
                dispatch({ t: "DEATH_SAVES_SET", participantId: p.id, pcId: p.refId ?? "", value })
              }
            />
          </div>
        )}
      </Section>

      {!isDefeated(p) && (
        <Section title="Attack">
          <AttackPanel encounter={encounter} attacker={p} attacks={attacks} onDamage={onDamage} />
        </Section>
      )}
      <Section>
        <div className="grid grid-cols-2 gap-3">
          <NumberField
            id={`temp-${p.id}`} label="Temp HP" value={p.tempHp}
            onCommit={(value) => dispatch({ t: "TEMP_HP_SET", participantId: p.id, value })}
          />
          <NumberField
            id={`init-${p.id}`} label="Initiative" value={p.initiative}
            onCommit={(value) => dispatch({ t: "INITIATIVE_SET", participantId: p.id, value })}
          />
        </div>
      </Section>

      {actions.other.length > 0 && (
        <Section title="Other actions"><Lines items={actions.other} /></Section>
      )}
      {monster && Boolean(monster.traits?.length) && (
        <Section title="Traits"><Lines items={monster.traits!} /></Section>
      )}

      <Section title="Conditions">
        <ConditionPicker
          active={p.conditions}
          conditions={[...new Set<string>([...SRD_CONDITIONS, ...p.conditions])]}
          onChange={(value) => dispatch({ t: "CONDITIONS_SET", participantId: p.id, value })}
        />
      </Section>

      {source && (
        <Section title={pc ? "Abilities and saves" : "Abilities"}>
          <div className="grid grid-cols-6 gap-1 text-center">
            {ABILITIES.map((ability) => (
              <div key={ability} className="rounded-md bg-combat-surface-raised py-1.5">
                <div className="text-xs uppercase text-combat-fg-muted">{ability}</div>
                <div className="font-mono font-bold">{formatMod(getAbilityMod(source.abilities[ability]))}</div>
                {pc && (
                  <div className="font-mono text-xs text-combat-fg-muted" title="Saving throw">
                    sv {formatMod(getSaveTotal(pc, ability))}
                  </div>
                )}
              </div>
            ))}
          </div>
          <p className="mt-2 text-sm text-combat-fg-muted">
            {pc && `Passive perception ${getPassivePerception(pc)}`}
            {monster && [`Speed ${monster.speed}`, monster.senses, monster.languages].filter(Boolean).join(" · ")}
          </p>
        </Section>
      )}

      {pc && <PcResources pc={pc} />}

      <Section title="Notes">
        <NotesField
          name={p.name}
          initial={p.notes ?? ""}
          onSave={(value) => dispatch({ t: "NOTES_SET", participantId: p.id, value })}
        />
      </Section>

      <Section>
        <Button
          variant="outline"
          onClick={() => {
            removeEncounterParticipant(encounter.id, p.id);
            onUnpin();
          }}
        >
          Remove from combat
        </Button>
      </Section>
    </div>
  );
}

function Section({ title, children }: { title?: string; children: React.ReactNode }) {
  return (
    <section className="border-b border-combat-border px-4 py-3 last:border-b-0">
      {title && <h3 className="mb-2 text-base text-combat-fg-muted">{title}</h3>}
      {children}
    </section>
  );
}

function Lines({ items }: { items: string[] }) {
  return (
    <ul className="space-y-1.5 text-base leading-snug">
      {items.map((item, i) => <li key={i}>{item}</li>)}
    </ul>
  );
}

function PcResources({ pc }: { pc: Pc }) {
  const slots = pc.spellcasting?.spellSlots?.filter((slot) => slot.total > 0) ?? [];
  if (!slots.length && !pc.resources.length) return null;
  const ability = pc.spellcasting?.spellcastingAbility;
  const spellMod = ability ? pc.proficiencyBonus + getAbilityMod(pc.abilities[ability]) : null;
  return (
    <Section title="Spells and resources">
      {spellMod !== null && (
        <p className="text-sm">Save DC <b className="font-mono">{8 + spellMod}</b>, attack <b className="font-mono">{formatMod(spellMod)}</b></p>
      )}
      {slots.length > 0 && (
        <p className="text-sm">
          Slots left:{" "}
          {slots.map((slot) => `level ${slot.level}: ${slot.total - slot.used}/${slot.total}`).join(", ")}
        </p>
      )}
      {pc.resources.length > 0 && <p className="text-sm">{pc.resources.join(", ")}</p>}
    </Section>
  );
}

function NumberField({
  id, label, value, onCommit,
}: {
  id: string;
  label: string;
  value: number | null;
  onCommit: (value: number | null) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const commit = () => {
    if (draft === null) return;
    const next = draft.trim() === "" ? null : Number(draft);
    setDraft(null);
    if (next !== value && !Number.isNaN(next)) onCommit(next);
  };
  return (
    <div>
      <FieldLabel htmlFor={id} className="mb-1 normal-case tracking-normal">{label}</FieldLabel>
      <Input
        id={id}
        type="number"
        value={draft ?? value ?? ""}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => { if (e.key === "Enter") commit(); }}
        className="font-mono"
      />
    </div>
  );
}

/** Saves after a short pause, and at once when the DM moves on to someone else. */
function NotesField({
  name, initial, onSave,
}: {
  name: string;
  initial: string;
  onSave: (value: string) => void;
}) {
  const pending = useRef<(() => void) | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const flush = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    pending.current?.();
    pending.current = null;
  };
  useEffect(() => flush, []);

  return (
    <Textarea
      aria-label={`Notes on ${name}`}
      defaultValue={initial}
      placeholder="Tactics, promises, readied actions…"
      rows={3}
      onChange={(e) => {
        const { value } = e.target;
        pending.current = () => onSave(value);
        if (timer.current) clearTimeout(timer.current);
        timer.current = setTimeout(flush, 800);
      }}
      onBlur={flush}
    />
  );
}
