"use client";

import { Suspense, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { useSearchParams } from "next/navigation";
import { Swords } from "lucide-react";
import { EncounterCompleteDialog } from "../../components/EncounterCompleteDialog";
import { Button, Card, Dialog, DialogClose, DialogContent, DialogTitle, LinkButton, PageShell, Pill, SectionTitle, Select } from "../../components/ui";
import { useAppStore } from "../../lib/store/appStore";
import { getDefaultEncounter } from "../../lib/engine/encounterSelectors";
import { isDefeated } from "../../lib/engine/participantHelpers";
import { PrepPhase } from "./PrepPhase";
import { CombatHeader, TurnControls, useCombatShortcuts } from "./CombatHeader";
import { CombatParticipantList } from "./CombatParticipantList";
import { CombatInspector } from "./CombatInspector";
import { PlayerAttackInbox } from "./PlayerAttackInbox";
import { useCombatDamage } from "./useCombatDamage";
import type { Encounter } from "../../lib/models/types";

const MOBILE_QUERY = "(max-width: 767px)";

/** True below the md breakpoint. False on the first render, so server and client agree. */
function useIsMobile() {
  return useSyncExternalStore(
    (onChange) => {
      const mq = window.matchMedia(MOBILE_QUERY);
      mq.addEventListener("change", onChange);
      return () => mq.removeEventListener("change", onChange);
    },
    () => window.matchMedia(MOBILE_QUERY).matches,
    () => false
  );
}

/** Height of the site header, which wraps to two lines on narrow screens. */
function useSiteHeaderHeight() {
  return useSyncExternalStore(
    (onChange) => {
      const header = document.querySelector("header");
      if (!header) return () => {};
      const observer = new ResizeObserver(onChange);
      observer.observe(header);
      return () => observer.disconnect();
    },
    () => document.querySelector("header")?.offsetHeight ?? 0,
    () => 0
  );
}

export default function EncounterPlayerPage() {
  return (
    <Suspense>
      <EncounterRunner />
    </Suspense>
  );
}

function EncounterRunner() {
  const { state, dispatchEncounterEvent, undoEncounterEvent } = useAppStore();
  const linkedId = useSearchParams().get("id");
  const [pickedId, setPickedId] = useState<string | null>(null);
  const [isEndEncounterOpen, setIsEndEncounterOpen] = useState(false);
  const [completedEncounterSnapshot, setCompletedEncounterSnapshot] = useState<Encounter | null>(null);
  const [pinned, setPinned] = useState<{ id: string; duringTurnOf: string | null } | null>(null);
  const isMobile = useIsMobile();
  const siteHeaderHeight = useSiteHeaderHeight();

  const encounters = useMemo(
    () => state.encounters.filter((e) => e.campaignId === state.activeCampaignId),
    [state.encounters, state.activeCampaignId]
  );

  // A link to an encounter that is gone falls back to the running or first one.
  const wantedId = pickedId ?? linkedId;
  const selectedId = encounters.some((e) => e.id === wantedId) ? wantedId : null;

  const selectedEncounter = useMemo(() => {
    return getDefaultEncounter(encounters, selectedId);
  }, [selectedId, encounters]);

  const monstersById = useMemo(() => {
    return new Map(state.monsters.map((monster) => [monster.id, monster]));
  }, [state.monsters]);

  const defeatedParticipants = useMemo(() => {
    if (!selectedEncounter) {
      return [];
    }
    return selectedEncounter.participants
      .filter(isDefeated)
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [selectedEncounter]);

  const { dealDamage, nudge } = useCombatDamage(selectedEncounter ?? null);

  const isLive = selectedEncounter?.combatMode === "live" && selectedEncounter.status !== "completed";
  useCombatShortcuts(isLive ? selectedEncounter.id : null);

  // The combat screen covers the page, so keep the page behind it from scrolling.
  useEffect(() => {
    if (!isLive) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "clip";
    return () => {
      document.body.style.overflow = prev;
    };
  }, [isLive]);

  // An opened participant stays open until the turn passes, then the active one shows again.
  const activeId = selectedEncounter?.activeParticipantId ?? null;
  const activeParticipant = selectedEncounter?.participants.find((p) => p.id === activeId) ?? null;
  const pinnedInspectorId = pinned && pinned.duringTurnOf === activeId ? pinned.id : null;
  const setPinnedInspectorId = (id: string | null) =>
    setPinned(id ? { id, duringTurnOf: activeId } : null);

  return (
    <>
      {/* Dialogs rendered outside PageShell so they stack correctly in combat mode */}
      {completedEncounterSnapshot && (
        <EncounterCompleteDialog
          encounter={completedEncounterSnapshot}
          monstersById={monstersById}
          open={!!completedEncounterSnapshot}
          onClose={() => setCompletedEncounterSnapshot(null)}
        />
      )}

      {/* End Encounter Dialog */}
      <Dialog open={isEndEncounterOpen} onOpenChange={setIsEndEncounterOpen}>
        <DialogContent maxWidth="md" aria-describedby={undefined}>
          <DialogTitle>End Encounter</DialogTitle>
          {selectedEncounter && (
            <div className="mt-4 space-y-4">
              <div className="space-y-1 text-sm text-muted">
                <p>
                  <span className="font-semibold text-foreground">Rounds:</span>{" "}
                  {selectedEncounter.round}
                </p>
                <p>
                  <span className="font-semibold text-foreground">Defeated:</span>{" "}
                  {defeatedParticipants.length === 0
                    ? "None"
                    : defeatedParticipants.map((p) => p.name).join(", ")}
                </p>
              </div>
              <div className="flex justify-end gap-2">
                <DialogClose asChild>
                  <Button variant="outline">Cancel</Button>
                </DialogClose>
                <Button
                  onClick={() => {
                    setCompletedEncounterSnapshot(selectedEncounter);
                    dispatchEncounterEvent(selectedEncounter.id, { t: "ENCOUNTER_COMPLETED" });
                    setIsEndEncounterOpen(false);
                  }}
                >
                  Complete Encounter
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {selectedEncounter && isLive ? (
        <div
          className="fixed inset-x-0 bottom-0 z-[5] flex animate-[combatEnter_200ms_ease-out_both] flex-col bg-combat-bg"
          style={{ top: siteHeaderHeight }}
        >
          <CombatHeader
            encounter={selectedEncounter}
            onOpenSetup={() =>
              dispatchEncounterEvent(selectedEncounter.id, { t: "COMBAT_MODE_SET", mode: "prep" })
            }
            onEndEncounter={() => setIsEndEncounterOpen(true)}
          />
          <div className="grid min-h-0 flex-1 md:grid-cols-[minmax(0,1fr)_320px] lg:grid-cols-[minmax(0,1fr)_400px]">
            <div className="flex min-h-0 flex-col">
              <PlayerAttackInbox encounter={selectedEncounter} onDamage={dealDamage} />
              <div className="min-h-0 flex-1">
                <CombatParticipantList
                  encounter={selectedEncounter}
                  pinnedInspectorId={pinnedInspectorId}
                  onPin={setPinnedInspectorId}
                  onDamage={dealDamage}
                  nudge={nudge}
                />
              </div>
            </div>
            {/* Desktop inspector panel — hidden on mobile */}
            {!isMobile && (
              <aside aria-label="Combatant details" className="min-h-0 border-l border-combat-border">
                <CombatInspector
                  encounter={selectedEncounter}
                  pinnedId={pinnedInspectorId}
                  onUnpin={() => setPinnedInspectorId(null)}
                  onDamage={dealDamage}
                />
              </aside>
            )}
          </div>

          {isMobile && (
            <div className="shrink-0 space-y-2 border-t border-combat-border bg-combat-surface p-2">
              {activeParticipant && !isDefeated(activeParticipant) && (
                <Button
                  variant="outline"
                  className="min-h-11 w-full gap-1.5"
                  onClick={() => setPinnedInspectorId(activeParticipant.id)}
                >
                  <Swords size={16} className="shrink-0" aria-hidden />
                  <span className="truncate">Attack with {activeParticipant.name}</span>
                </Button>
              )}
              <TurnControls encounter={selectedEncounter} />
            </div>
          )}

          {/* Mobile inspector — bottom sheet, opens when a participant is pinned on mobile */}
          <Dialog
            open={isMobile && pinnedInspectorId !== null}
            onOpenChange={(open) => { if (!open) setPinnedInspectorId(null); }}
          >
            <DialogContent variant="sheet" aria-describedby={undefined} className="p-0">
              <DialogTitle className="sr-only">Combatant details</DialogTitle>
              <CombatInspector
                encounter={selectedEncounter}
                pinnedId={pinnedInspectorId}
                onUnpin={() => setPinnedInspectorId(null)}
                onDamage={dealDamage}
              />
            </DialogContent>
          </Dialog>
        </div>
      ) : (
        <PageShell>
          <SectionTitle
            title="Run combat"
            subtitle="Set the initiative, then start."
          />

          <div className="grid gap-6">
            <Card className="space-y-4">
              {selectedEncounter ? (
                <>
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-lg font-semibold">{selectedEncounter.name}</h3>
                        <Pill
                          label={selectedEncounter.status === "completed" ? "Completed" : selectedEncounter.isRunning ? "Live" : "Prep"}
                          tone={selectedEncounter.status === "completed" ? "neutral" : selectedEncounter.isRunning ? "accent" : "neutral"}
                        />
                      </div>
                      <p className="text-sm text-muted">
                        {selectedEncounter.location || "Unknown location"}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <div className="flex flex-col gap-1">
                        <span className="text-[0.6rem] uppercase tracking-[0.2em] text-muted">
                          Encounter
                        </span>
                        <Select
                          aria-label="Encounter"
                          className="w-56"
                          value={selectedEncounter.id}
                          onChange={(event) => setPickedId(event.target.value)}
                        >
                          {encounters.map((encounter) => (
                            <option key={encounter.id} value={encounter.id}>
                              {encounter.name}
                            </option>
                          ))}
                        </Select>
                      </div>
                    </div>
                  </div>

                  {selectedEncounter.status === "completed" ? (
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <p className="text-sm text-muted">This encounter is finished.</p>
                      {selectedEncounter.eventLog.at(-1)?.t === "ENCOUNTER_COMPLETED" && (
                        <Button variant="outline" onClick={() => undoEncounterEvent(selectedEncounter.id)}>
                          Reopen encounter
                        </Button>
                      )}
                    </div>
                  ) : (
                    <PrepPhase encounter={selectedEncounter} />
                  )}
                </>
              ) : (
                <div className="rounded-xl border border-black/10 bg-surface-strong px-5 py-8 text-center">
                  <p className="text-sm font-medium text-foreground">No encounters yet</p>
                  <p className="mt-1 text-sm text-muted">
                    Build an encounter first, then come back here to run it.
                  </p>
                  <LinkButton href="/encounters/builder" variant="outline" className="mt-4">
                    Build an encounter
                  </LinkButton>
                </div>
              )}
            </Card>
          </div>
        </PageShell>
      )}
    </>
  );
}
