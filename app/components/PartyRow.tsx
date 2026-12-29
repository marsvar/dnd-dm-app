import { Zap } from "lucide-react";
import { formatMod, getInitiativeBonus, getPassivePerception } from "../lib/engine/pcEngine";
import type { Pc } from "../lib/models/types";
import { ParticipantAvatar } from "./ParticipantAvatar";
import { ConditionChip, HpBar } from "./ui";

/** One character on one line. The caller wraps it in the link or button that opens it. */
export function PartyRow({ pc, playerName }: { pc: Pc; playerName?: string }) {
  const about = [`${pc.className} ${pc.level}`, playerName].filter(Boolean).join(" · ");

  return (
    <span className="flex min-h-14 w-full items-center gap-3 px-2 py-1.5">
      <ParticipantAvatar name={pc.name} visual={pc.visual} size="sm" />
      <span className="min-w-0 flex-1">
        <span className="flex min-w-0 items-center gap-1.5">
          <span className="truncate text-base font-bold leading-tight">{pc.name}</span>
          {pc.inspiration && (
            <span title="Has inspiration" className="shrink-0 text-accent">
              <Zap size={15} aria-hidden />
              <span className="sr-only">Has inspiration</span>
            </span>
          )}
        </span>
        <span className="block truncate text-sm text-muted">{about}</span>
        {pc.conditions.length > 0 && (
          <span className="mt-0.5 flex flex-wrap gap-1">
            {pc.conditions.map((c) => <ConditionChip key={c} label={c} />)}
          </span>
        )}
      </span>
      <Stat label="AC" name="Armor class" value={pc.ac} />
      <Stat label="Init" name="Initiative" value={formatMod(getInitiativeBonus(pc))} className="max-sm:hidden" />
      <Stat label="PP" name="Passive perception" value={getPassivePerception(pc)} />
      <span className="flex w-20 shrink-0 flex-col gap-1 sm:w-24">
        <span className="whitespace-nowrap text-right font-mono text-base font-bold leading-none">
          <span className="sr-only">Hit points </span>
          {pc.currentHp}
          <span className="font-normal text-muted">/{pc.maxHp}</span>
          {pc.tempHp > 0 && <span className="text-hp-temp"> +{pc.tempHp}</span>}
        </span>
        <HpBar current={pc.currentHp} max={pc.maxHp} className="h-1.5" />
      </span>
    </span>
  );
}

const Stat = ({
  label, name, value, className = "",
}: {
  label: string;
  name: string;
  value: string | number;
  className?: string;
}) => (
  <span className={`w-9 shrink-0 text-center leading-tight ${className}`}>
    <span className="block text-xs text-muted" aria-hidden>{label}</span>
    <span className="sr-only">{name} </span>
    <span className="block font-mono text-base font-bold">{value}</span>
  </span>
);
