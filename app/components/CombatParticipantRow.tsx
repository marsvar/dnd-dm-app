"use client";
import { useEffect, useRef } from "react";
import { Brain, Zap } from "lucide-react";
import { cn, ConditionChip, HpBar } from "./ui";
import { DeathSaveTracker } from "./DeathSaveTracker";
import { ParticipantAvatar } from "./ParticipantAvatar";
import type { DeathSaves, EncounterParticipant } from "../lib/models/types";

interface Props {
  participant: EncounterParticipant;
  isActive: boolean;
  isSelected: boolean;
  /** Selected while someone else has the turn. */
  isTarget: boolean;
  onSelect: (id: string) => void;
  onDeathSaves: (value: DeathSaves) => void;
  hasInspiration: boolean;
  /** DC of a concentration check the DM should call for now. */
  concentrationDc: number | null;
}

/** One line in the initiative. A click makes it the target and shows its details. */
export function CombatParticipantRow({
  participant: p, isActive, isSelected, isTarget, onSelect, onDeathSaves, hasInspiration, concentrationDc,
}: Props) {
  const rowRef = useRef<HTMLLIElement>(null);

  // The turn can pass to someone below the fold in a large fight.
  useEffect(() => {
    if (isActive) rowRef.current?.scrollIntoView({ block: "nearest" });
  }, [isActive]);

  const isDying = p.kind === "pc" && p.currentHp !== null && p.currentHp <= 0;

  return (
    <li
      ref={rowRef}
      aria-current={isActive ? "true" : undefined}
      className={cn(
        "rounded-lg",
        isActive && "bg-combat-active-row-bg",
        isSelected && "shadow-[inset_0_0_0_2px_var(--accent)]"
      )}
    >
      <button
        type="button"
        aria-pressed={isSelected}
        onClick={() => onSelect(p.id)}
        className={cn(
          "flex min-h-11 w-full items-center gap-2 rounded-lg px-2 py-0.5 text-left md:min-h-12 md:gap-2.5",
          !isActive && "hover:bg-surface-strong"
        )}
      >
        <span className="w-6 shrink-0 text-right font-mono text-base font-bold">
          <span className="sr-only">Initiative </span>
          {p.initiative ?? "–"}
        </span>
        <ParticipantAvatar name={p.name} visual={p.visual} size="sm" />
        <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-1.5 gap-y-0.5">
          <span className="max-w-full truncate text-base font-bold leading-tight">{p.name}</span>
          <span className="sr-only">{p.kind}</span>
          {isActive && <Tag isStrong>Turn</Tag>}
          {isTarget && <Tag>Target</Tag>}
          {p.concentrating && (
            <span title="Concentrating" className="text-accent">
              <Brain size={15} aria-hidden /><span className="sr-only">Concentrating</span>
            </span>
          )}
          {hasInspiration && (
            <span title="Has inspiration" className="text-accent">
              <Zap size={15} aria-hidden /><span className="sr-only">Has inspiration</span>
            </span>
          )}
          {p.conditions.map((c) => <ConditionChip key={c} label={c} />)}
          <span role="status">
            {concentrationDc !== null && (
              <span className="rounded-md bg-[var(--btn-damage-bg)] px-1.5 py-0.5 text-sm font-bold text-[color:var(--btn-damage-fg)]">
                Concentration check, DC {concentrationDc}
              </span>
            )}
          </span>
        </span>
        <span className="w-11 shrink-0 text-right font-mono text-sm md:w-13">
          <span className="text-muted">AC</span> <b>{p.ac ?? "–"}</b>
        </span>
        <span className="flex w-20 shrink-0 flex-col gap-1 md:w-24">
          <span className="whitespace-nowrap text-right font-mono text-base font-bold leading-none">
            <span className="sr-only">Hit points </span>
            {p.currentHp ?? "–"}
            <span className="font-normal text-muted">/{p.maxHp ?? "–"}</span>
            {(p.tempHp ?? 0) > 0 && <span className="text-hp-temp"> +{p.tempHp}</span>}
          </span>
          {p.maxHp !== null && p.currentHp !== null && (
            <HpBar current={p.currentHp} max={p.maxHp} className="h-1.5" />
          )}
        </span>
      </button>

      {isDying && (
        <div className="pl-10">
          <DeathSaveTracker name={p.name} value={p.deathSaves} onChange={onDeathSaves} />
        </div>
      )}
    </li>
  );
}

const Tag = ({ isStrong, children }: { isStrong?: boolean; children: string }) => (
  <span
    className={cn(
      "rounded-md px-1.5 text-sm font-bold leading-snug",
      isStrong ? "bg-accent text-[color:var(--on-accent)]" : "bg-accent-soft text-accent"
    )}
  >
    {children}
  </span>
);
