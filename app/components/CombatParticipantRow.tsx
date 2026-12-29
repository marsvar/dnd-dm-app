"use client";
import { useRef, useEffect } from "react";
import { Zap, Brain } from "lucide-react";
import { cn, ConditionChip, HpBar, Input } from "./ui";
import { DeathSaveTracker } from "./DeathSaveTracker";
import { ParticipantAvatar } from "./ParticipantAvatar";
import type { DeathSaves, EncounterParticipant } from "../lib/models/types";

interface Props {
  participant: EncounterParticipant;
  isActive: boolean;
  isExpanded: boolean;
  onExpand: (id: string) => void;
  onCollapse: () => void;
  onPin: (id: string) => void;
  onDamage: (id: string, amount: number) => void;
  onHeal: (id: string, amount: number) => void;
  onDeathSaves?: (value: DeathSaves) => void;
  inspiration?: boolean;
  onToggleInspiration?: () => void;
  concentrating?: boolean;
  onToggleConcentration?: () => void;
  /** DC of a concentration check the DM should call for now. */
  concentrationDc?: number | null;
}

export function CombatParticipantRow({
  participant: p, isActive, isExpanded,
  onExpand, onCollapse, onPin, onDamage, onHeal, onDeathSaves,
  inspiration, onToggleInspiration,
  concentrating, onToggleConcentration, concentrationDc,
}: Props) {
  const inputRef = useRef<HTMLInputElement>(null);
  const rowRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (isExpanded) inputRef.current?.focus();
  }, [isExpanded]);

  // The turn can pass to someone below the fold in a large fight.
  useEffect(() => {
    if (isActive) rowRef.current?.scrollIntoView({ block: "nearest" });
  }, [isActive]);

  const commit = (apply: (id: string, amount: number) => void) => {
    const amount = parseInt(inputRef.current?.value ?? "", 10);
    if (!isNaN(amount) && amount > 0) {
      apply(p.id, amount);
      onCollapse();
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Escape") onCollapse();
    else if (e.key === "Enter") {
      e.preventDefault();
      commit(e.shiftKey ? onHeal : onDamage);
    }
  };

  const isDying = p.kind === "pc" && p.currentHp !== null && p.currentHp <= 0;

  return (
    <div
      ref={rowRef}
      aria-current={isActive ? "true" : undefined}
      onClick={(e) => {
        // Keeps the list container from collapsing the row again.
        e.stopPropagation();
        if (!isExpanded) onExpand(p.id);
      }}
      className={cn(
        "rounded-lg border-l-4 cursor-pointer px-2 py-1.5 transition-colors sm:px-3",
        isActive
          ? "border-l-combat-active-border bg-combat-active-row-bg"
          : "border-l-transparent hover:bg-combat-surface-raised"
      )}
    >
      <div className="flex items-center gap-2 sm:gap-3">
        <span
          className="w-7 shrink-0 text-right font-mono text-base font-bold text-combat-fg"
          title="Initiative"
          aria-label={`Initiative ${p.initiative ?? "not set"}`}
        >
          {p.initiative ?? "–"}
        </span>

        <button
          type="button"
          onClick={(e) => { e.stopPropagation(); onPin(p.id); }}
          className="flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-full"
          aria-label={`Show details for ${p.name}`}
        >
          <ParticipantAvatar
            name={p.name}
            visual={p.visual}
            size="sm"
            className={cn(isActive && "ring-2 ring-offset-1 ring-combat-active-avatar-ring")}
          />
        </button>

        <div className="min-w-0 flex-1">
          <div className={cn("truncate text-base font-bold", isActive ? "text-combat-active-name" : "text-combat-fg")}>
            {p.name}
          </div>
          <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
            <span className="text-xs font-semibold uppercase text-combat-fg-muted">{p.kind}</span>
            {p.conditions.map((c) => (
              <ConditionChip key={c} label={c} />
            ))}
          </div>
        </div>

        {!isExpanded && (
          <>
            {onToggleConcentration && (
              <FlagButton
                icon={Brain}
                on={Boolean(concentrating)}
                onClick={onToggleConcentration}
                label={`${concentrating ? "Remove" : "Mark"} concentration for ${p.name}`}
                className={concentrating ? "flex" : "hidden sm:flex"}
              />
            )}
            {onToggleInspiration && (
              <FlagButton
                icon={Zap}
                on={Boolean(inspiration)}
                onClick={onToggleInspiration}
                label={`${inspiration ? "Remove" : "Grant"} inspiration for ${p.name}`}
                className={inspiration ? "flex" : "hidden sm:flex"}
              />
            )}
            <span className="w-14 shrink-0 text-right font-mono text-sm text-combat-fg">
              <span className="text-combat-fg-muted">AC</span> <b>{p.ac ?? "–"}</b>
            </span>
            <button
              type="button"
              onClick={(e) => { e.stopPropagation(); onExpand(p.id); }}
              className="flex min-h-11 w-20 shrink-0 flex-col justify-center gap-1 rounded-md sm:w-28"
              aria-label={`${p.name}: ${p.currentHp ?? "no"} of ${p.maxHp ?? "no"} hit points. Apply damage or healing`}
            >
              <span className="whitespace-nowrap text-right font-mono text-base font-bold text-combat-fg">
                {p.currentHp ?? "–"}
                <span className="font-normal text-combat-fg-muted">/{p.maxHp ?? "–"}</span>
                {(p.tempHp ?? 0) > 0 && <span className="text-hp-temp"> +{p.tempHp}</span>}
              </span>
              {p.maxHp !== null && p.currentHp !== null && (
                <HpBar current={p.currentHp} max={p.maxHp} className="h-1.5" />
              )}
            </button>
          </>
        )}

        {isExpanded && (
          <div className="flex shrink-0 items-center gap-1.5" onClick={(e) => e.stopPropagation()}>
            <Input
              ref={inputRef}
              type="number"
              inputMode="numeric"
              min={1}
              placeholder="0"
              onKeyDown={handleKeyDown}
              aria-label={`Hit points to remove from or give ${p.name}`}
              title="Enter for damage, Shift+Enter to heal"
              className="h-11 w-16 border-accent px-1 text-center font-mono text-base font-bold"
            />
            <button
              type="button"
              onClick={() => commit(onDamage)}
              className="h-11 rounded-lg px-2.5 text-sm font-bold hover:opacity-85 sm:px-3"
              style={{ backgroundColor: "var(--btn-damage-bg)", color: "var(--btn-damage-fg)" }}
            >
              Damage
            </button>
            <button
              type="button"
              onClick={() => commit(onHeal)}
              className="h-11 rounded-lg px-2.5 text-sm font-bold hover:opacity-85 sm:px-3"
              style={{ backgroundColor: "var(--btn-heal-bg)", color: "var(--btn-heal-fg)" }}
            >
              Heal
            </button>
          </div>
        )}
      </div>

      {isDying && onDeathSaves && (
        <div className="pl-9 sm:pl-10">
          <DeathSaveTracker name={p.name} value={p.deathSaves} onChange={onDeathSaves} />
        </div>
      )}

      {concentrationDc != null && (
        <div
          role="status"
          className="mt-1 rounded-md px-3 py-1 text-center text-sm font-bold"
          style={{ backgroundColor: "var(--btn-damage-bg)", color: "var(--btn-damage-fg)" }}
        >
          Concentration check, DC {concentrationDc}
        </div>
      )}
    </div>
  );
}

function FlagButton({
  icon: Icon, on, onClick, label, className,
}: {
  icon: typeof Zap;
  on: boolean;
  onClick: () => void;
  label: string;
  className?: string;
}) {
  return (
    <button
      type="button"
      onClick={(e) => { e.stopPropagation(); onClick(); }}
      aria-label={label}
      aria-pressed={on}
      title={label}
      className={cn(
        "h-9 w-7 shrink-0 items-center justify-center rounded",
        on ? "text-combat-active-border" : "text-combat-fg-muted opacity-50 hover:opacity-100",
        className
      )}
    >
      <Icon size={16} />
    </button>
  );
}
