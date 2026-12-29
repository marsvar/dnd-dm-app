// app/encounters/player/CombatHeader.tsx
"use client";
import { useCallback, useEffect } from "react";
import { flushSync } from "react-dom";
import { ChevronLeft, ChevronRight, Minus, Plus, Undo2 } from "lucide-react";
import { useAppStore } from "../../lib/store/appStore";
import type { Encounter, EncounterParticipant } from "../../lib/models/types";
import type { EncounterEvent } from "../../lib/engine/encounterEvents";
import { TopBarControls } from "../../components/Nav";
import { Button, cn } from "../../components/ui";
import { AMOUNT_FIELD_ID } from "./SelectedPanel";

function describeEvent(event: EncounterEvent, participants: EncounterParticipant[]): string {
  const name =
    "participantId" in event
      ? participants.find((p) => p.id === event.participantId)?.name ?? "participant"
      : "";
  switch (event.t) {
    case "DAMAGE_APPLIED": return `${event.amount} damage to ${name}`;
    case "HEAL_APPLIED": return `${event.amount} healing to ${name}`;
    case "CONDITIONS_SET": return `conditions on ${name}`;
    case "CONCENTRATION_SET": return `concentration on ${name}`;
    case "SPELL_CAST": return `${name} casting ${event.name}`;
    case "NOTES_SET": return `notes on ${name}`;
    case "TEMP_HP_SET": return `temp HP on ${name}`;
    case "DEATH_SAVES_SET": return `death save for ${name}`;
    case "INITIATIVE_SET": return `initiative for ${name}`;
    case "PARTICIPANT_ADDED": return `adding ${event.participant.name}`;
    case "PARTICIPANT_REMOVED": return "removing a combatant";
    case "PARTICIPANT_UPDATED": return `edit of ${name}`;
    case "TURN_ADVANCED": return event.direction === 1 ? "next turn" : "previous turn";
    case "ROUND_SET": return "round change";
    case "ROLL_RECORDED": return `roll for ${event.context}`;
    case "COMBAT_STARTED": return "combat start";
    case "COMBAT_STOPPED": return "combat stop";
    case "COMBAT_MODE_SET": return event.mode === "live" ? "opening combat" : "opening setup";
    case "ENCOUNTER_COMPLETED": return "ending the encounter";
  }
}

interface Props {
  encounter: Encounter;
  onOpenSetup: () => void;
  onEndEncounter: () => void;
}

/** The encounter's controls in the bar on top. On narrow screens the turn buttons sit at the bottom. */
export function CombatHeader({ encounter, onOpenSetup, onEndEncounter }: Props) {
  const { dispatchEncounterEvent } = useAppStore();
  const setRound = (value: number) =>
    dispatchEncounterEvent(encounter.id, { t: "ROUND_SET", value: Math.max(1, value) });

  return (
    <TopBarControls>
      <h1 className="min-w-0 truncate text-xl max-lg:max-w-[40%]">{encounter.name}</h1>
      <div className="flex shrink-0 items-center">
        <RoundButton label="Previous round" onClick={() => setRound(encounter.round - 1)} disabled={encounter.round <= 1}>
          <Minus size={14} />
        </RoundButton>
        <span className="whitespace-nowrap text-base text-muted">
          Round <b className="font-mono text-xl text-foreground">{encounter.round}</b>
        </span>
        <RoundButton label="Next round" onClick={() => setRound(encounter.round + 1)}>
          <Plus size={14} />
        </RoundButton>
      </div>
      <div className="flex min-w-0 flex-1 items-center justify-end gap-2 lg:justify-center">
        <UndoButton encounter={encounter} />
        <div className="hidden shrink-0 gap-2 lg:flex"><TurnButtons encounter={encounter} /></div>
      </div>
      <EncounterButtons onOpenSetup={onOpenSetup} onEndEncounter={onEndEncounter} className="hidden lg:flex" />
    </TopBarControls>
  );
}

export function EncounterButtons({
  onOpenSetup, onEndEncounter, className,
}: Omit<Props, "encounter"> & { className?: string }) {
  return (
    <div className={cn("flex shrink-0 gap-2", className)}>
      <Button variant="outline" onClick={onOpenSetup} className="px-3">Setup</Button>
      <Button variant="outline" onClick={onEndEncounter} className="px-3">End</Button>
    </div>
  );
}

function RoundButton({
  label, onClick, disabled, children,
}: {
  label: string;
  onClick: () => void;
  disabled?: boolean;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      disabled={disabled}
      className="hidden h-9 w-7 items-center justify-center rounded text-muted hover:text-foreground disabled:opacity-30 sm:flex"
    >
      {children}
    </button>
  );
}

function UndoButton({ encounter }: { encounter: Encounter }) {
  const { undoEncounterEvent } = useAppStore();
  const lastEvent = encounter.eventLog[encounter.eventLog.length - 1];
  const label = lastEvent ? `Undo ${describeEvent(lastEvent, encounter.participants)}` : "Nothing to undo";
  return (
    <Button
      variant="outline"
      onClick={() => undoEncounterEvent(encounter.id)}
      disabled={!lastEvent}
      aria-label={label}
      title={label}
      className="min-h-9 w-56 min-w-0 justify-start gap-1.5 px-3 disabled:opacity-50"
    >
      <Undo2 size={16} className="shrink-0" aria-hidden />
      <span className="truncate">{label}</span>
    </Button>
  );
}

export function TurnButtons({ encounter }: { encounter: Encounter }) {
  const { advanceEncounterTurn } = useAppStore();
  return (
    <>
      <Button
        variant="outline"
        onClick={() => advanceEncounterTurn(encounter.id, -1)}
        aria-label="Previous turn"
        title="Previous turn (←)"
        className="gap-1 px-3 max-lg:min-h-11 max-lg:flex-1"
      >
        <ChevronLeft size={16} aria-hidden /> Previous
      </Button>
      <Button
        onClick={() => advanceEncounterTurn(encounter.id, 1)}
        title="Next turn (→)"
        className="gap-1 px-5 text-base font-bold max-lg:min-h-11 max-lg:flex-[2]"
      >
        Next turn <ChevronRight size={18} aria-hidden />
      </Button>
    </>
  );
}

/** → ] N next turn, ← [ P previous turn, Ctrl/⌘ Z undo, a digit goes to the amount field. Off while typing or in a dialog. */
export function useCombatShortcuts(encounterId: string, onShowAmount: () => void) {
  const { advanceEncounterTurn, undoEncounterEvent } = useAppStore();

  const handle = useCallback((e: KeyboardEvent) => {
    if (e.repeat) return;
    const el = e.target as HTMLElement | null;
    if (el?.closest?.("input, textarea, select, [contenteditable=true], [role=dialog]")) return;
    if (document.querySelector("[role=dialog]")) return;
    const key = e.key.toLowerCase();
    if (e.metaKey || e.ctrlKey) {
      if (key !== "z" || e.shiftKey) return;
      e.preventDefault();
      undoEncounterEvent(encounterId);
    } else if (["arrowright", "]", "n"].includes(key)) {
      e.preventDefault();
      advanceEncounterTurn(encounterId, 1);
    } else if (["arrowleft", "[", "p"].includes(key)) {
      e.preventDefault();
      advanceEncounterTurn(encounterId, -1);
    } else if (/^\d$/.test(key)) {
      // The field can sit behind the other tab, and only a visible field takes focus.
      // The browser then types the digit into it.
      flushSync(onShowAmount);
      document.getElementById(AMOUNT_FIELD_ID)?.focus();
    }
  }, [encounterId, advanceEncounterTurn, undoEncounterEvent, onShowAmount]);

  useEffect(() => {
    window.addEventListener("keydown", handle);
    return () => window.removeEventListener("keydown", handle);
  }, [handle]);
}
