"use client";

import { useState, type ReactNode } from "react";
import { Copy, Plus, X } from "lucide-react";
import { ParticipantAvatar } from "../components/ParticipantAvatar";
import { Button, Input, Select } from "../components/ui";
import { challengeOf, type EncounterSummary } from "../lib/engine/encounterSummary";
import { suggestUniqueName } from "../lib/engine/selectors";
import type { Encounter, EncounterParticipant, Monster, Pc } from "../lib/models/types";
import { useAppStore } from "../lib/store/appStore";
import { DifficultyTag } from "./DifficultyTag";

const digits = (text: string) => {
  const clean = text.replace(/[^0-9]/g, "");
  return clean === "" ? null : Number(clean);
};

/** Name, difficulty and everyone in one encounter. Changes are saved as you type. */
export function EncounterEditor({
  encounter, isNew, summary, party, monstersById, actions,
}: {
  encounter: Encounter;
  /** Just made: start in the name field. */
  isNew: boolean;
  summary: EncounterSummary;
  party: Pc[];
  monstersById: Map<string, Monster>;
  actions: ReactNode;
}) {
  const {
    updateEncounter, addEncounterParticipant, updateEncounterParticipant, removeEncounterParticipant,
  } = useAppStore();
  // An empty name is allowed while typing, but not saved.
  const [name, setName] = useState(encounter.name);
  const isLocked = encounter.isRunning;
  const { participants } = encounter;

  const missing = party.filter((pc) => !participants.some((p) => p.kind === "pc" && p.refId === pc.id));
  const addPc = (pc: Pc) =>
    addEncounterParticipant(encounter.id, {
      name: pc.name,
      kind: "pc",
      refId: pc.id,
      initiative: null,
      ac: pc.ac,
      maxHp: pc.maxHp,
      currentHp: pc.currentHp,
      tempHp: pc.tempHp,
      conditions: [...pc.conditions],
      visual: pc.visual,
      deathSaves: pc.deathSaves ?? null,
    });

  const duplicate = (p: EncounterParticipant) =>
    addEncounterParticipant(encounter.id, {
      name: suggestUniqueName(p.name.replace(/\s+\d+$/, ""), participants.map((other) => other.name)),
      kind: p.kind,
      refId: p.refId,
      initiative: null,
      ac: p.ac,
      maxHp: p.maxHp,
      currentHp: p.maxHp,
      tempHp: 0,
      conditions: [],
      visual: p.visual,
      deathSaves: null,
    });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-3">
        <label className="min-w-0 flex-1 basis-44">
          <span className="text-xs text-muted">Name</span>
          <Input
            value={name}
            disabled={isLocked}
            autoFocus={isNew}
            onFocus={(e) => isNew && e.target.select()}
            onChange={(e) => {
              setName(e.target.value);
              if (e.target.value.trim()) updateEncounter(encounter.id, { name: e.target.value.trim() });
            }}
            onBlur={() => setName(encounter.name)}
          />
        </label>
        <label className="min-w-0 flex-1 basis-36">
          <span className="text-xs text-muted">Location</span>
          <Input
            value={encounter.location ?? ""}
            disabled={isLocked}
            onChange={(e) => updateEncounter(encounter.id, { location: e.target.value || undefined })}
          />
        </label>
        <div className="flex flex-wrap gap-2">{actions}</div>
      </div>

      {isLocked && (
        <p className="text-sm text-muted">Combat is running. Make changes on the combat screen.</p>
      )}

      <Difficulty summary={summary} />

      {!isLocked && missing.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" onClick={() => missing.forEach(addPc)}>
            <Plus size={14} aria-hidden />
            <span className="ml-1">Add whole party</span>
          </Button>
          {missing.map((pc) => (
            <Button
              key={pc.id}
              variant="ghost"
              className="border border-dashed border-line px-3"
              onClick={() => addPc(pc)}
              aria-label={`Add ${pc.name}`}
            >
              <Plus size={14} aria-hidden />
              <span className="ml-1">{pc.name}</span>
            </Button>
          ))}
        </div>
      )}

      {participants.length === 0 ? (
        <p className="py-3 text-sm text-muted">Nobody here yet. Add the party and pick monsters.</p>
      ) : (
        <ul className="divide-y divide-line border-y border-line">
          {participants.map((p) => (
            <ParticipantLine
              key={p.id}
              participant={p}
              challenge={challengeOf(p, monstersById)}
              isLocked={isLocked}
              onChange={(changes) => updateEncounterParticipant(encounter.id, p.id, changes)}
              onDuplicate={() => duplicate(p)}
              onRemove={() => removeEncounterParticipant(encounter.id, p.id)}
            />
          ))}
        </ul>
      )}

      {!isLocked && (
        <CustomForm
          onAdd={(custom) =>
            addEncounterParticipant(encounter.id, {
              ...custom,
              initiative: null,
              currentHp: custom.maxHp,
              tempHp: 0,
              conditions: [],
              visual: { fallback: "initials" },
              deathSaves: null,
            })
          }
        />
      )}
    </div>
  );
}

function Difficulty({ summary: s }: { summary: EncounterSummary }) {
  const { easy, medium, hard, deadly } = s.thresholds;
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-lg bg-surface-strong px-3 py-2 text-sm">
      <DifficultyTag difficulty={s.difficulty} />
      <span>Total CR <b className="font-mono">{s.totalCr}</b></span>
      <span>
        <b className="font-mono">{s.adjustedXp}</b> adjusted XP{" "}
        <span className="text-muted">({s.baseXp} × {s.multiplier})</span>
      </span>
      {s.partySize > 0 && (
        <span className="text-muted">
          Easy {easy}, medium {medium}, hard {hard}, deadly {deadly}
        </span>
      )}
    </div>
  );
}

function ParticipantLine({
  participant: p, challenge, isLocked, onChange, onDuplicate, onRemove,
}: {
  participant: EncounterParticipant;
  challenge: string | null;
  isLocked: boolean;
  onChange: (changes: { name?: string; ac?: number | null; maxHp?: number | null; currentHp?: number | null }) => void;
  onDuplicate: () => void;
  onRemove: () => void;
}) {
  const [name, setName] = useState(p.name);

  return (
    <li className="flex flex-wrap items-center gap-2 py-1.5">
      <ParticipantAvatar name={p.name} visual={p.visual} size="sm" />
      <div className="min-w-0 flex-1 basis-32">
        <Input
          aria-label={`Name of ${p.name}`}
          value={name}
          disabled={isLocked}
          onChange={(e) => {
            setName(e.target.value);
            if (e.target.value.trim()) onChange({ name: e.target.value.trim() });
          }}
          onBlur={() => setName(p.name)}
          style={{ backgroundColor: "transparent" }}
          className="border-transparent px-1 py-0.5 text-base font-bold shadow-none hover:border-line"
        />
        <p className="truncate px-1 text-sm leading-tight text-muted">
          {p.kind === "pc" ? "PC" : p.kind === "npc" ? "NPC" : "Monster"}
          {challenge && `, CR ${challenge}`}
        </p>
      </div>
      <div className="flex items-center gap-2 max-sm:w-full max-sm:pl-9">
        <label className="flex items-center gap-1 text-sm text-muted">
          AC
          <Input
            inputMode="numeric"
            aria-label={`AC of ${p.name}`}
            value={p.ac ?? ""}
            disabled={isLocked}
            onChange={(e) => onChange({ ac: digits(e.target.value) })}
            className="w-13 px-1 text-center font-mono"
          />
        </label>
        <label className="flex items-center gap-1 text-sm text-muted">
          HP
          <Input
            inputMode="numeric"
            aria-label={`Hit points of ${p.name}`}
            value={p.currentHp ?? ""}
            disabled={isLocked}
            onChange={(e) => {
              const hp = digits(e.target.value);
              // A character keeps its own maximum.
              onChange(p.kind === "pc" ? { currentHp: hp } : { currentHp: hp, maxHp: hp });
            }}
            className="w-15 px-1 text-center font-mono"
          />
        </label>
        {!isLocked && (
          <>
            <Button
              variant="ghost"
              className={p.kind === "pc" ? "invisible px-2" : "px-2"}
              onClick={onDuplicate}
              aria-label={`Add another ${p.name}`}
              title="Add another"
            >
              <Copy size={16} aria-hidden />
            </Button>
            <Button variant="ghost" className="px-2" onClick={onRemove} aria-label={`Remove ${p.name}`} title="Remove">
              <X size={16} aria-hidden />
            </Button>
          </>
        )}
      </div>
    </li>
  );
}

const EMPTY = { name: "", kind: "npc" as "npc" | "monster", ac: "", hp: "" };

function CustomForm({
  onAdd,
}: {
  onAdd: (custom: { name: string; kind: "npc" | "monster"; ac: number | null; maxHp: number | null }) => void;
}) {
  const [form, setForm] = useState(EMPTY);
  const set = (changes: Partial<typeof EMPTY>) => setForm((prev) => ({ ...prev, ...changes }));

  return (
    <form
      aria-label="Add someone without a stat block"
      className="flex flex-wrap items-center gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (!form.name.trim()) return;
        onAdd({ name: form.name.trim(), kind: form.kind, ac: digits(form.ac), maxHp: digits(form.hp) });
        setForm(EMPTY);
      }}
    >
      <Input
        aria-label="Name"
        placeholder="Someone else, by name"
        value={form.name}
        onChange={(e) => set({ name: e.target.value })}
        className="min-w-0 flex-1 basis-40"
      />
      <Select
        aria-label="Kind"
        value={form.kind}
        onChange={(e) => set({ kind: e.target.value as "npc" | "monster" })}
        className="w-auto"
      >
        <option value="npc">NPC</option>
        <option value="monster">Monster</option>
      </Select>
      <Input aria-label="AC" placeholder="AC" inputMode="numeric" value={form.ac} onChange={(e) => set({ ac: e.target.value })} className="w-15" />
      <Input aria-label="Hit points" placeholder="HP" inputMode="numeric" value={form.hp} onChange={(e) => set({ hp: e.target.value })} className="w-15" />
      <Button type="submit" variant="outline" disabled={!form.name.trim()}>Add</Button>
    </form>
  );
}
