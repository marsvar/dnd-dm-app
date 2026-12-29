import type { ReactNode } from "react";
import { Zap } from "lucide-react";
import { formatMod, getInitiativeBonus, getPassivePerception } from "../lib/engine/pcEngine";
import type { ParticipantVisual, Pc } from "../lib/models/types";
import { ParticipantAvatar } from "./ParticipantAvatar";
import { ConditionChip, HpBar } from "./ui";

type Character = Pick<Pc, "name" | "inspiration" | "conditions" | "currentHp" | "maxHp" | "tempHp"> & {
  visual?: ParticipantVisual;
};

/** One character on one line. The caller wraps it in the link or button that opens it. */
export function PartyRow({ pc, playerName }: { pc: Pc; playerName?: string }) {
  return (
    <CharacterRow character={pc} about={[`${pc.className} ${pc.level}`, playerName].filter(Boolean).join(" · ")}>
      <RowStat label="AC" name="Armor class" value={pc.ac} />
      <RowStat label="Init" name="Initiative" value={formatMod(getInitiativeBonus(pc))} className="max-sm:hidden" />
      <RowStat label="PP" name="Passive perception" value={getPassivePerception(pc)} />
    </CharacterRow>
  );
}

/** The line itself, for a character of which only parts are known. */
export function CharacterRow({
  character: c, about, tag, children,
}: {
  character: Character;
  about: string;
  tag?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <span className="flex min-h-14 w-full items-center gap-3 px-2 py-1.5">
      <ParticipantAvatar name={c.name} visual={c.visual} size="sm" />
      <span className="min-w-0 flex-1">
        <span className="flex min-w-0 items-center gap-1.5">
          <span className="truncate text-base font-bold leading-tight">{c.name}</span>
          {tag}
          {c.inspiration && (
            <span title="Has inspiration" className="shrink-0 text-accent">
              <Zap size={15} aria-hidden />
              <span className="sr-only">Has inspiration</span>
            </span>
          )}
        </span>
        <span className="block truncate text-sm text-muted">{about}</span>
        {c.conditions.length > 0 && (
          <span className="mt-0.5 flex flex-wrap gap-1">
            {c.conditions.map((name) => <ConditionChip key={name} label={name} />)}
          </span>
        )}
      </span>
      {children}
      <span className="w-20 shrink-0 sm:w-24">
        <HitPoints current={c.currentHp} max={c.maxHp} temp={c.tempHp} />
      </span>
    </span>
  );
}

export const HitPoints = ({
  current, max, temp,
}: {
  current: number | null;
  max: number | null;
  temp: number | null;
}) => (
  <span className="flex flex-col gap-1">
    <span className="whitespace-nowrap text-right font-mono text-base font-bold leading-none">
      <span className="sr-only">Hit points </span>
      {current ?? "–"}
      <span className="font-normal text-muted">/{max ?? "–"}</span>
      {(temp ?? 0) > 0 && <span className="text-hp-temp"> +{temp}</span>}
    </span>
    <HpBar current={current ?? 0} max={max ?? 0} className="h-1.5" />
  </span>
);

export const RowStat = ({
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
