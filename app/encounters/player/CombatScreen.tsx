// app/encounters/player/CombatScreen.tsx
"use client";
import { useCallback, useState } from "react";
import { cn } from "../../components/ui";
import type { Encounter } from "../../lib/models/types";
import { ActingPanel } from "./ActingPanel";
import { CombatHeader, EncounterButtons, TurnButtons, useCombatShortcuts } from "./CombatHeader";
import { CombatParticipantList } from "./CombatParticipantList";
import { PlayerAttackInbox } from "./PlayerAttackInbox";
import { RecentEvents } from "./RecentEvents";
import { SelectedPanel } from "./SelectedPanel";
import { useCombatDamage } from "./useCombatDamage";

type Tab = "attacks" | "details";

interface Props {
  encounter: Encounter;
  onOpenSetup: () => void;
  onEndEncounter: () => void;
}

/**
 * Three fixed columns: the initiative, whoever has the turn, and whoever is selected.
 * Below the xl breakpoint the last two share one place, with a tab for each.
 */
export function CombatScreen({ encounter, onOpenSetup, onEndEncounter }: Props) {
  const activeId = encounter.activeParticipantId;
  // Both last until the turn passes, then the screen follows whoever is next.
  const [picked, setPicked] = useState<{ id: string; duringTurnOf: string | null } | null>(null);
  const [openTab, setOpenTab] = useState<{ tab: Tab; duringTurnOf: string | null } | null>(null);
  const showDetails = useCallback(() => setOpenTab({ tab: "details", duringTurnOf: activeId }), [activeId]);
  useCombatShortcuts(encounter.id, showDetails);
  const { dealDamage, nudge } = useCombatDamage(encounter);

  const find = (id: string | null) => encounter.participants.find((p) => p.id === id) ?? null;
  const acting = find(activeId);
  const selected = (picked?.duringTurnOf === activeId ? find(picked.id) : null) ?? acting;
  const target = selected?.id === activeId ? null : selected;
  const tab = openTab?.duringTurnOf === activeId ? openTab.tab : "attacks";

  const panelClass = "min-h-0 min-w-0 bg-surface p-2.5 xl:overflow-y-auto xl:rounded-lg xl:border xl:border-line xl:p-3";

  return (
    <div className="fixed inset-x-0 bottom-0 top-[var(--bar-height)] z-[5] bg-background text-foreground lg:left-[var(--rail-width)]">
      <CombatHeader encounter={encounter} onOpenSetup={onOpenSetup} onEndEncounter={onEndEncounter} />
      <div className="grid h-full grid-rows-[minmax(0,1fr)_auto] md:grid-cols-2 md:grid-rows-1 md:gap-2 md:p-2 xl:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)_minmax(0,1fr)]">
        <div className="flex min-h-0 flex-col overflow-hidden bg-surface md:rounded-lg md:border md:border-line">
          <PlayerAttackInbox encounter={encounter} onDamage={dealDamage} />
          <div className="min-h-0 flex-1 overflow-y-auto p-1.5">
            <CombatParticipantList
              encounter={encounter}
              selectedId={selected?.id ?? null}
              onSelect={(id) => setPicked({ id, duringTurnOf: activeId })}
              nudge={nudge}
            />
            <EncounterButtons
              onOpenSetup={onOpenSetup}
              onEndEncounter={onEndEncounter}
              className="mt-1.5 lg:hidden [&>*]:min-h-10 [&>*]:flex-1"
            />
            <RecentEvents encounter={encounter} />
          </div>
        </div>

        <div className="flex min-h-0 flex-col bg-surface max-md:border-t-2 max-md:border-accent md:max-xl:rounded-lg md:max-xl:border md:max-xl:border-line xl:contents">
          <div className="flex gap-0.5 p-1.5 pb-0 xl:hidden">
            {([["attacks", acting?.name], ["details", selected?.name]] as const).map(([name, who]) => (
              <button
                key={name}
                type="button"
                aria-pressed={tab === name}
                onClick={() => setOpenTab({ tab: name, duringTurnOf: activeId })}
                className={cn(
                  "flex min-h-10 min-w-0 flex-1 items-center justify-center gap-1 rounded-md px-2 text-base font-bold",
                  tab === name ? "bg-accent text-[color:var(--on-accent)]" : "bg-surface-strong text-muted"
                )}
              >
                <span className="truncate">{who ?? "No one"}</span> {name}
              </button>
            ))}
          </div>
          {/* A set height on a phone, so the list never moves when the panel changes. */}
          <div className="min-h-0 max-xl:overflow-y-auto max-md:h-[21rem] md:max-xl:flex-1 xl:contents">
            <section aria-label="Whose turn it is" className={cn(panelClass, tab !== "attacks" && "max-xl:hidden")}>
              <ActingPanel encounter={encounter} participant={acting} target={target} onDamage={dealDamage} />
            </section>
            <section aria-label="Selected combatant" className={cn(panelClass, tab !== "details" && "max-xl:hidden")}>
              {selected ? (
                <SelectedPanel
                  key={selected.id}
                  encounter={encounter}
                  participant={selected}
                  onDamage={dealDamage}
                  onRemoved={() => setPicked(null)}
                />
              ) : (
                <p className="text-base text-muted">Choose someone in the list to see details.</p>
              )}
            </section>
          </div>
          <div className="flex gap-2 border-t border-line p-2 lg:hidden"><TurnButtons encounter={encounter} /></div>
        </div>
      </div>
    </div>
  );
}
