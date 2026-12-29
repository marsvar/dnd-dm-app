// app/encounters/player/SelectedPanel.tsx
"use client";
import { useEffect, useRef, useState } from "react";
import { Brain, Zap, type LucideIcon } from "lucide-react";
import { DeathSaveTracker } from "../../components/DeathSaveTracker";
import { Button, cn, ConditionPicker, FieldLabel, HpBar, Input, Textarea } from "../../components/ui";
import { SRD_CONDITIONS } from "../../lib/data/srd";
import { splitMonsterActions } from "../../lib/engine/attacks";
import { useAppStore } from "../../lib/store/appStore";
import type { Encounter, EncounterParticipant } from "../../lib/models/types";
import { AbilityGrid, CombatantFacts, CombatantHeading, sourceOf } from "./CombatantFacts";

/** Typing a number anywhere on the combat screen goes to this field. */
export const AMOUNT_FIELD_ID = "combat-amount";

interface Props {
  encounter: Encounter;
  /** Give the panel a `key` per participant, so nothing typed carries over. */
  participant: EncounterParticipant;
  onDamage: (participantId: string, amount: number) => string | null;
  onRemoved: () => void;
}

/** Whoever is selected in the list: hit points, conditions and notes. */
export function SelectedPanel({ encounter, participant: p, onDamage, onRemoved }: Props) {
  const { dispatchEncounterEvent, removeEncounterParticipant, updatePc, state } = useAppStore();
  const source = sourceOf(p, state.pcs, state.monsters);
  const { pc, monster } = source;
  // The panel beside this one already shows the rest for whoever has the turn.
  const isActing = p.id === encounter.activeParticipantId;

  const dispatch = (event: Parameters<typeof dispatchEncounterEvent>[1]) =>
    dispatchEncounterEvent(encounter.id, event);

  return (
    <div className="space-y-2.5">
      <CombatantHeading participant={p} source={source}>
        <span className="shrink-0 text-base text-muted">
          AC <b className="font-mono text-xl text-foreground">{p.ac ?? "–"}</b>
        </span>
      </CombatantHeading>

      <div>
        <p className="mb-1 font-mono text-base text-muted">
          <b className="text-2xl text-foreground">{p.currentHp ?? "–"}</b> / {p.maxHp ?? "–"} HP
          {(p.tempHp ?? 0) > 0 && <b className="text-hp-temp"> +{p.tempHp} temp</b>}
        </p>
        <HpBar current={p.currentHp ?? 0} max={p.maxHp ?? 0} />
      </div>

      <HpControls
        name={p.name}
        onDamage={(amount) => onDamage(p.id, amount)}
        onHeal={(amount) => dispatch({ t: "HEAL_APPLIED", participantId: p.id, amount })}
        onTempHp={(value) => dispatch({ t: "TEMP_HP_SET", participantId: p.id, value })}
      />

      {p.kind === "pc" && p.currentHp !== null && p.currentHp <= 0 && (
        <DeathSaveTracker
          name={p.name}
          value={p.deathSaves}
          onChange={(value) =>
            dispatch({ t: "DEATH_SAVES_SET", participantId: p.id, pcId: p.refId ?? "", value })
          }
        />
      )}

      <AbilityGrid source={source} />

      <div>
        <h3 className="mb-1 font-[family-name:var(--font-body)] text-sm font-bold tracking-normal text-muted">Conditions</h3>
        <ConditionPicker
          active={p.conditions}
          conditions={[...new Set<string>([...SRD_CONDITIONS, ...p.conditions])]}
          onChange={(value) => dispatch({ t: "CONDITIONS_SET", participantId: p.id, value })}
        />
      </div>

      <div className="flex flex-wrap items-end gap-2">
        <Flag
          icon={Brain}
          label="Concentrating"
          isOn={Boolean(p.concentrating)}
          onClick={() => dispatch({ t: "CONCENTRATION_SET", participantId: p.id, value: !p.concentrating })}
        />
        {pc && (
          <Flag
            icon={Zap}
            label="Inspiration"
            isOn={pc.inspiration}
            onClick={() => updatePc(pc.id, { inspiration: !pc.inspiration })}
          />
        )}
        <InitiativeField
          id={`init-${p.id}`}
          value={p.initiative}
          onCommit={(value) => dispatch({ t: "INITIATIVE_SET", participantId: p.id, value })}
        />
      </div>

      <NotesField
        name={p.name}
        initial={p.notes ?? ""}
        onSave={(value) => dispatch({ t: "NOTES_SET", participantId: p.id, value })}
      />

      <div className={cn(isActing && "xl:hidden")}>
        <CombatantFacts source={source} otherActions={monster?.actions ? allActions(monster.actions) : []} />
      </div>

      <Button
        variant="outline"
        onClick={() => {
          removeEncounterParticipant(encounter.id, p.id);
          onRemoved();
        }}
      >
        Remove from combat
      </Button>
    </div>
  );
}

function allActions(actions: string[]) {
  const { attacks, other } = splitMonsterActions(actions);
  return [...attacks.map((a) => `${a.name}. ${a.summary}`), ...other];
}

function HpControls({
  name, onDamage, onHeal, onTempHp,
}: {
  name: string;
  onDamage: (amount: number) => void;
  onHeal: (amount: number) => void;
  onTempHp: (amount: number) => void;
}) {
  const [text, setText] = useState("");
  const field = useRef<HTMLInputElement>(null);
  const amount = /^\d+$/.test(text) ? Number(text) : null;

  const commit = (apply: (amount: number) => void, min: number) => {
    if (amount === null || amount < min) return;
    apply(amount);
    setText("");
    // Hands the arrow keys back to the turn order.
    field.current?.blur();
  };

  return (
    <div className="flex gap-1.5">
      <Input
        ref={field}
        id={AMOUNT_FIELD_ID}
        inputMode="numeric"
        autoComplete="off"
        placeholder="Amount"
        aria-label={`Amount of damage or healing for ${name}`}
        title="Enter for damage, Shift+Enter to heal"
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            setText("");
            e.currentTarget.blur();
          } else if (e.key === "Enter") {
            e.preventDefault();
            commit(e.shiftKey ? onHeal : onDamage, 1);
          }
        }}
        className="h-11 min-w-0 flex-1 px-2 font-mono text-base font-bold xl:h-10"
      />
      <Button
        disabled={!amount}
        onClick={() => commit(onDamage, 1)}
        className="shrink-0 bg-[var(--btn-damage-bg)] px-3 text-[color:var(--btn-damage-fg)] hover:bg-[var(--btn-damage-bg)] hover:opacity-90 disabled:opacity-50"
      >
        Damage
      </Button>
      <Button
        disabled={!amount}
        onClick={() => commit(onHeal, 1)}
        className="shrink-0 bg-[var(--btn-heal-bg)] px-3 text-[color:var(--btn-heal-fg)] hover:bg-[var(--btn-heal-bg)] hover:opacity-90 disabled:opacity-50"
      >
        Heal
      </Button>
      <Button
        variant="outline"
        disabled={amount === null}
        onClick={() => commit(onTempHp, 0)}
        title="Sets temporary hit points. 0 removes them."
        className="shrink-0 px-3 disabled:opacity-50"
      >
        Temp HP
      </Button>
    </div>
  );
}

function Flag({
  icon: Icon, label, isOn, onClick,
}: {
  icon: LucideIcon;
  label: string;
  isOn: boolean;
  onClick: () => void;
}) {
  return (
    <Button
      variant="outline"
      aria-pressed={isOn}
      onClick={onClick}
      className={cn("min-h-9 gap-1.5 px-3 py-1", isOn && "border-accent bg-accent-soft text-accent")}
    >
      <Icon size={16} aria-hidden /> {label}
    </Button>
  );
}

function InitiativeField({
  id, value, onCommit,
}: {
  id: string;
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
    <div className="flex items-center gap-1.5">
      <FieldLabel htmlFor={id} className="text-sm normal-case tracking-normal">Initiative</FieldLabel>
      <Input
        id={id}
        type="number"
        value={draft ?? value ?? ""}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => { if (e.key === "Enter") commit(); }}
        className="h-9 w-14 px-1 text-center font-mono"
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
      rows={2}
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
