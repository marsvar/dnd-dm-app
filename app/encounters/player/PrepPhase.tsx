// app/encounters/player/PrepPhase.tsx
"use client";
import { useState, useCallback, useEffect } from "react";
import {
  Button, Input, cn,
} from "../../components/ui";
import { ParticipantAvatar } from "../../components/ParticipantAvatar";
import { TurnOrderPreview } from "../../components/TurnOrderPreview";
import { useAppStore } from "../../lib/store/appStore";
import { getInitiativeMod } from "../../lib/engine/participantHelpers";
import { formatMod } from "../../lib/engine/pcEngine";
import type { Encounter } from "../../lib/models/types";

interface Props {
  encounter: Encounter;
}

export function PrepPhase({ encounter }: Props) {
  const { dispatchEncounterEvent, startEncounter, stopEncounter, state } = useAppStore();
  const pcs = state.pcs;
  const monsters = state.monsters;

  // Local draft values for initiative inputs (before committing on blur/enter)
  const [initDrafts, setInitDrafts] = useState<Record<string, string>>({});

  // Sort: initiative desc, name asc; nulls at bottom
  const sorted = [...encounter.participants].sort((a, b) => {
    if (a.initiative === null && b.initiative === null) return a.name.localeCompare(b.name);
    if (a.initiative === null) return 1;
    if (b.initiative === null) return -1;
    if (b.initiative !== a.initiative) return b.initiative - a.initiative;
    return a.name.localeCompare(b.name);
  });

  const rollOne = useCallback(
    (participantId: string) => {
      const p = encounter.participants.find((x) => x.id === participantId);
      if (!p) return;
      const mod = getInitiativeMod(p, pcs, monsters);
      const d20 = Math.ceil(Math.random() * 20);
      dispatchEncounterEvent(encounter.id, { t: "INITIATIVE_SET", participantId, value: d20 + mod });
    },
    [encounter, pcs, monsters, dispatchEncounterEvent]
  );

  const rollAll = useCallback(() => {
    for (const p of encounter.participants) {
      if (p.initiative === null) {
        const mod = getInitiativeMod(p, pcs, monsters);
        const d20 = Math.ceil(Math.random() * 20);
        dispatchEncounterEvent(encounter.id, { t: "INITIATIVE_SET", participantId: p.id, value: d20 + mod });
      }
    }
  }, [encounter, pcs, monsters, dispatchEncounterEvent]);

  const commitInitiative = useCallback(
    (participantId: string) => {
      const draft = initDrafts[participantId];
      if (draft === undefined) return;
      const parsed = parseInt(draft, 10);
      if (!isNaN(parsed)) {
        dispatchEncounterEvent(encounter.id, { t: "INITIATIVE_SET", participantId, value: parsed });
      }
      setInitDrafts((prev) => {
        const next = { ...prev };
        delete next[participantId];
        return next;
      });
    },
    [initDrafts, encounter.id, dispatchEncounterEvent]
  );

  const handleLaunch = useCallback(() => {
    dispatchEncounterEvent(encounter.id, { t: "COMBAT_MODE_SET", mode: "live" });
    // Coming back from setup keeps the turn; starting again would reset it.
    if (!encounter.isRunning) startEncounter(encounter.id);
  }, [encounter.id, encounter.isRunning, dispatchEncounterEvent, startEncounter]);

  // ⌘↵ keyboard shortcut to launch combat
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
        e.preventDefault();
        handleLaunch();
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [handleLaunch]);

  return (
    <div className="space-y-6">
      {/* Initiative table */}
      <div>
        <div className="flex items-center justify-between mb-4">
          <span className="text-xs font-bold uppercase tracking-widest text-muted">
            Initiative Order
          </span>
          <Button variant="outline" onClick={rollAll}>
            Roll All
          </Button>
        </div>

        {/* Column headers */}
        <div className="grid grid-cols-[28px_1fr_136px] sm:grid-cols-[28px_1fr_136px_52px_80px] gap-3 items-center px-2 pb-2 border-b border-black/10">
          <div />
          <span className="text-[0.62rem] font-bold uppercase tracking-widest text-muted">Participant</span>
          <span className="text-[0.62rem] font-bold uppercase tracking-widest text-muted text-center">Initiative</span>
          <span className="hidden text-[0.62rem] font-bold uppercase tracking-widest text-muted text-center sm:block">AC</span>
          <span className="hidden sm:block text-[0.62rem] font-bold uppercase tracking-widest text-muted text-center">HP</span>
        </div>

        {/* Participant rows */}
        <div className="divide-y divide-black/5">
          {sorted.map((p) => {
            const hasInit = p.initiative !== null;
            const draft = initDrafts[p.id];
            const displayVal = draft !== undefined
              ? draft
              : p.initiative !== null ? String(p.initiative) : "";

            return (
              <div
                key={p.id}
                className={cn(
                  "grid grid-cols-[28px_1fr_136px] sm:grid-cols-[28px_1fr_136px_52px_80px] gap-3 items-center py-2.5 px-2 transition-opacity",
                  hasInit ? "opacity-100" : "opacity-65"
                )}
              >
                <ParticipantAvatar name={p.name} visual={p.visual} size="sm" />
                <div className="min-w-0">
                  <div className="truncate text-sm font-semibold text-foreground">{p.name}</div>
                  <div className="text-[0.6rem] font-bold uppercase tracking-wide text-muted">{p.kind}</div>
                </div>

                {/* Initiative: inline input + optional d20 button */}
                <div className="flex items-center justify-center gap-1.5">
                  <Input
                    type="number"
                    value={displayVal}
                    placeholder="—"
                    aria-label={`Initiative for ${p.name}`}
                    className="w-14 px-1 text-center font-mono font-bold text-sm [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                    onChange={(e) =>
                      setInitDrafts((prev) => ({ ...prev, [p.id]: e.target.value }))
                    }
                    onBlur={() => commitInitiative(p.id)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") commitInitiative(p.id);
                    }}
                  />
                  {!hasInit && (
                    <Button
                      variant="ghost"
                      className="whitespace-nowrap px-2 font-mono"
                      onClick={() => rollOne(p.id)}
                      aria-label={`Roll initiative for ${p.name}`}
                    >
                      d20{formatMod(getInitiativeMod(p, pcs, monsters))}
                    </Button>
                  )}
                </div>

                <div className="hidden text-center font-mono font-bold text-sm sm:block">{p.ac ?? "—"}</div>
                <div className="hidden text-center font-mono text-sm sm:block">
                  {p.currentHp !== null && p.maxHp !== null
                    ? `${p.currentHp}/${p.maxHp}` : "—"}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Live turn order preview — pass pre-sorted array to avoid duplicating sort logic */}
      <TurnOrderPreview participants={sorted} />

      {/* Footer must come BEFORE the spacer so the spacer provides clearance */}
      <PrepLaunchFooter
        encounter={encounter}
        onLaunch={handleLaunch}
        onStop={() => stopEncounter(encounter.id)}
      />

      {/* Spacer for fixed footer */}
      <div className="h-20" />
    </div>
  );
}

export function PrepLaunchFooter({
  encounter,
  onLaunch,
  onStop,
}: {
  encounter: Encounter;
  onLaunch: () => void;
  onStop: () => void;
}) {
  const rolledCount = encounter.participants.filter((p) => p.initiative !== null).length;
  const totalCount = encounter.participants.length;
  const pending = totalCount - rolledCount;

  return (
    <div className="fixed bottom-0 left-0 right-0 z-10 flex items-center justify-between gap-4 border-t border-black/10 bg-background/90 px-4 py-3 backdrop-blur-sm sm:px-6">
      <span className="text-sm text-muted">
        <strong className="text-foreground">{rolledCount} of {totalCount}</strong>{" "}
        initiatives rolled{pending > 0 && ` · ${pending} pending`}
      </span>
      <div className="flex items-center gap-3">
        {encounter.isRunning && (
          <Button variant="outline" onClick={onStop}>
            Stop combat
          </Button>
        )}
        <Button variant="primary" onClick={onLaunch} disabled={!totalCount}>
          {encounter.isRunning ? "Back to combat" : "Start combat"}
        </Button>
      </div>
    </div>
  );
}
