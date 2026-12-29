// app/encounters/player/CombatHeader.tsx
"use client";
import { useCallback, useEffect } from "react";
import { ChevronLeft, ChevronRight, Minus, Plus, Undo2 } from "lucide-react";
import { useAppStore } from "../../lib/store/appStore";
import type { Encounter, EncounterParticipant } from "../../lib/models/types";
import type { EncounterEvent } from "../../lib/engine/encounterEvents";
import { ExportMenu } from "../../components/ExportMenu";
import { Button } from "../../components/ui";
import { encounterToMarkdown, encounterToJSON, slugify } from "../../lib/export/formatters";
import { downloadFile } from "../../lib/export/download";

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

/** Name, round and secondary actions on top. On a phone the turn controls sit at the bottom. */
export function CombatHeader({ encounter, onOpenSetup, onEndEncounter }: Props) {
  const { dispatchEncounterEvent, state } = useAppStore();

  const exportAs = (format: "md" | "json") => {
    const logEntries = state.log.filter((l) => l.encounterId === encounter.id);
    const date = new Date().toISOString().slice(0, 10);
    downloadFile(
      format === "md" ? encounterToMarkdown(encounter, logEntries) : encounterToJSON(encounter, logEntries),
      `${slugify(encounter.name)}-${date}.${format}`,
      format === "md" ? "text/markdown" : "application/json"
    );
  };

  const setRound = (value: number) =>
    dispatchEncounterEvent(encounter.id, { t: "ROUND_SET", value: Math.max(1, value) });

  return (
    <header className="flex shrink-0 items-center gap-2 border-b border-combat-border bg-combat-surface px-3 py-2 sm:gap-4 sm:px-4">
      <h1 className="min-w-0 truncate text-lg text-combat-fg">{encounter.name}</h1>

      <div className="flex shrink-0 items-center rounded-lg bg-combat-surface-raised px-1">
        <RoundButton label="Previous round" onClick={() => setRound(encounter.round - 1)} disabled={encounter.round <= 1}>
          <Minus size={14} />
        </RoundButton>
        <span className="whitespace-nowrap px-1.5 text-sm text-combat-fg-muted sm:px-0.5">
          Round <b className="font-mono text-xl text-combat-round-number">{encounter.round}</b>
        </span>
        <RoundButton label="Next round" onClick={() => setRound(encounter.round + 1)}>
          <Plus size={14} />
        </RoundButton>
      </div>

      <div className="hidden min-w-0 flex-1 justify-center md:flex">
        <TurnControls encounter={encounter} />
      </div>

      <div className="ml-auto flex shrink-0 items-center gap-1.5 md:ml-0">
        <span className="hidden sm:block">
          <ExportMenu onMarkdown={() => exportAs("md")} onJSON={() => exportAs("json")} />
        </span>
        <Button variant="outline" onClick={onOpenSetup} className="px-3 sm:px-4">Setup</Button>
        <Button variant="outline" onClick={onEndEncounter} className="px-3 sm:px-4">End</Button>
      </div>
    </header>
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
      className="hidden h-9 w-7 items-center justify-center text-combat-fg-muted hover:text-combat-fg disabled:opacity-30 sm:flex"
    >
      {children}
    </button>
  );
}

export function TurnControls({ encounter }: { encounter: Encounter }) {
  const { advanceEncounterTurn, undoEncounterEvent } = useAppStore();
  const lastEvent = encounter.eventLog[encounter.eventLog.length - 1];
  const undoLabel = lastEvent ? `Undo ${describeEvent(lastEvent, encounter.participants)}` : "Nothing to undo";

  return (
    <div className="flex min-w-0 flex-1 items-center justify-center gap-2">
      <Button
        variant="outline"
        onClick={() => undoEncounterEvent(encounter.id)}
        disabled={!lastEvent}
        aria-label={undoLabel}
        title={undoLabel}
        className="min-h-11 min-w-0 max-w-[16rem] flex-1 gap-1.5 px-3 disabled:opacity-40"
      >
        <Undo2 size={16} className="shrink-0" aria-hidden />
        <span className="truncate">{undoLabel}</span>
      </Button>
      <Button
        variant="outline"
        onClick={() => advanceEncounterTurn(encounter.id, -1)}
        aria-label="Previous turn"
        title="Previous turn (←)"
        className="min-h-11 shrink-0 gap-1 px-3"
      >
        <ChevronLeft size={16} aria-hidden />
        <span className="hidden lg:inline">Previous</span>
      </Button>
      <Button
        onClick={() => advanceEncounterTurn(encounter.id, 1)}
        title="Next turn (→)"
        className="min-h-11 shrink-0 gap-1 px-5 text-base"
      >
        Next turn
        <ChevronRight size={18} aria-hidden />
      </Button>
    </div>
  );
}

/** → ] N next turn, ← [ P previous turn, Ctrl/⌘ Z undo. Off while typing or in a dialog. */
export function useCombatShortcuts(encounterId: string | null) {
  const { advanceEncounterTurn, undoEncounterEvent } = useAppStore();

  const handle = useCallback((e: KeyboardEvent) => {
    if (!encounterId || e.repeat) return;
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
    }
  }, [encounterId, advanceEncounterTurn, undoEncounterEvent]);

  useEffect(() => {
    window.addEventListener("keydown", handle);
    return () => window.removeEventListener("keydown", handle);
  }, [handle]);
}
