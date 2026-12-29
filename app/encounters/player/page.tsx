"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { EncounterCompleteDialog } from "../../components/EncounterCompleteDialog";
import { Button, Card, Dialog, DialogClose, DialogContent, DialogTitle, LinkButton, PageShell, Pill, SectionTitle, Select } from "../../components/ui";
import { useAppStore } from "../../lib/store/appStore";
import { getDefaultEncounter } from "../../lib/engine/encounterSelectors";
import { isDefeated } from "../../lib/engine/participantHelpers";
import { PrepPhase } from "./PrepPhase";
import { useCombatShortcuts } from "./CombatHeader";
import { CombatScreen } from "./CombatScreen";
import type { Encounter } from "../../lib/models/types";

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
        <CombatScreen
          encounter={selectedEncounter}
          onOpenSetup={() =>
            dispatchEncounterEvent(selectedEncounter.id, { t: "COMBAT_MODE_SET", mode: "prep" })
          }
          onEndEncounter={() => setIsEndEncounterOpen(true)}
        />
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
