"use client";

import { useMemo, useState } from "react";
import { Plus } from "lucide-react";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { ExportMenu } from "../components/ExportMenu";
import { DETAILS_CLASS, SelectableRow, useRevealDetails } from "../components/ListWithDetails";
import { MonsterPicker } from "../components/MonsterPicker";
import { Button, Card, EncounterStatusBadge, LinkButton, PageShell } from "../components/ui";
import { getPartyPcs } from "../lib/engine/campaignSelectors";
import { summarizeEncounter } from "../lib/engine/encounterSummary";
import { suggestUniqueName } from "../lib/engine/selectors";
import { downloadFile } from "../lib/export/download";
import { encounterToJSON, encounterToMarkdown, slugify } from "../lib/export/formatters";
import type { Encounter, Monster } from "../lib/models/types";
import { useAppStore } from "../lib/store/appStore";
import { DifficultyTag } from "./DifficultyTag";
import { EncounterEditor } from "./EncounterEditor";

export default function EncountersPage() {
  const { state, addEncounter, removeEncounter, addEncounterParticipant } = useAppStore();
  const campaignId = state.activeCampaignId;
  const [pickedId, setPickedId] = useState<string | null>(null);
  const [newId, setNewId] = useState<string | null>(null);
  const [isRemoveOpen, setIsRemoveOpen] = useState(false);
  const { detailsRef, reveal } = useRevealDetails();

  const encounters = useMemo(
    () => (campaignId ? state.encounters.filter((e) => e.campaignId === campaignId) : state.encounters),
    [state.encounters, campaignId]
  );
  const party = useMemo(() => getPartyPcs(state, campaignId), [state, campaignId]);
  const monstersById = useMemo(() => new Map(state.monsters.map((m) => [m.id, m])), [state.monsters]);
  const pcsById = useMemo(() => new Map(state.pcs.map((pc) => [pc.id, pc])), [state.pcs]);

  const open = encounters.filter((e) => e.status !== "completed");
  const completed = encounters.filter((e) => e.status === "completed");
  // An encounter that is gone falls back to the first one.
  const selected = encounters.find((e) => e.id === pickedId) ?? open[0] ?? completed[0] ?? null;

  const summaryOf = (e: Encounter) => summarizeEncounter(e.participants, monstersById, pcsById);

  const create = () => {
    const name = suggestUniqueName("New encounter", encounters.map((e) => e.name));
    const id = addEncounter(name, undefined, campaignId ?? undefined);
    setNewId(id);
    setPickedId(id);
    reveal();
  };

  const addMonster = (monster: Monster, hp = monster.hp) => {
    if (!selected) return;
    addEncounterParticipant(selected.id, {
      name: suggestUniqueName(monster.name, selected.participants.map((p) => p.name)),
      kind: "monster",
      refId: monster.id,
      initiative: null,
      ac: monster.ac,
      maxHp: hp,
      currentHp: hp,
      tempHp: 0,
      conditions: [],
      visual: monster.visual,
      deathSaves: null,
    });
  };

  const download = (e: Encounter, format: "md" | "json") => {
    const log = state.log.filter((l) => l.encounterId === e.id);
    const name = `${slugify(e.name)}-${new Date().toISOString().slice(0, 10)}.${format}`;
    if (format === "md") downloadFile(encounterToMarkdown(e, log), name, "text/markdown");
    else downloadFile(encounterToJSON(e, log), name, "application/json");
  };

  const row = (e: Encounter) => (
    <li key={e.id}>
      <SelectableRow
        isSelected={e.id === selected?.id}
        onSelect={() => {
          setPickedId(e.id);
          reveal();
        }}
      >
        <span className="flex min-h-14 flex-col justify-center gap-0.5 px-2 py-1.5">
          <span className="flex items-center gap-2">
            <span className="min-w-0 flex-1 truncate text-base font-bold leading-tight">{e.name}</span>
            {e.isRunning && <EncounterStatusBadge status="live" className="shrink-0" />}
          </span>
          <span className="flex items-center gap-2 text-sm text-muted">
            <span className="min-w-0 flex-1 truncate">
              {[e.location, `${e.participants.length} in it`].filter(Boolean).join(" · ")}
            </span>
            <DifficultyTag difficulty={summaryOf(e).difficulty} />
          </span>
        </span>
      </SelectableRow>
    </li>
  );

  return (
    <PageShell className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="mr-auto text-2xl font-semibold">Encounters</h1>
        <Button onClick={create}>
          <Plus size={14} aria-hidden />
          <span className="ml-1.5">New encounter</span>
        </Button>
      </div>

      {!selected ? (
        <Card className="py-8 text-center">
          <p className="font-bold">No encounters yet</p>
          <p className="mt-1 text-sm text-muted">Make one, add the party and pick monsters.</p>
        </Card>
      ) : (
        <div className="grid items-start grid-cols-1 gap-4 lg:grid-cols-[16rem_minmax(0,1fr)] xl:grid-cols-[16rem_minmax(0,1fr)_22rem]">
          <Card className="lg:row-span-2 xl:row-span-1">
            <ul className="-mx-2 -my-1 space-y-0.5">{open.map(row)}</ul>
            {completed.length > 0 && (
              <>
                <h2 className="mb-2 mt-4 text-base text-muted">Completed</h2>
                <ul className="-mx-2 space-y-0.5">{completed.map(row)}</ul>
              </>
            )}
          </Card>

          <div ref={detailsRef} className={DETAILS_CLASS}>
            <Card>
              <EncounterEditor
                key={selected.id}
                encounter={selected}
                isNew={selected.id === newId}
                summary={summaryOf(selected)}
                party={party}
                monstersById={monstersById}
                actions={
                  <>
                    {selected.eventLog.length > 0 && (
                      <ExportMenu
                        onMarkdown={() => download(selected, "md")}
                        onJSON={() => download(selected, "json")}
                      />
                    )}
                    {!selected.isRunning && (
                      <Button variant="outline" onClick={() => setIsRemoveOpen(true)}>Delete</Button>
                    )}
                    {selected.status !== "completed" && selected.participants.length > 0 && (
                      <LinkButton href={`/encounters/player?id=${selected.id}`}>
                        {selected.isRunning ? "Resume combat" : "Run combat"}
                      </LinkButton>
                    )}
                  </>
                }
              />
            </Card>
          </div>

          {!selected.isRunning && (
            <Card className="min-w-0 xl:sticky xl:top-[calc(var(--bar-height)+1.25rem)]">
              <h2 className="mb-2 text-lg font-semibold">Add monsters</h2>
              <MonsterPicker
                monsters={state.monsters}
                onPickMonster={(monster) => addMonster(monster)}
                onRollAdd={addMonster}
                listClassName="max-h-[24rem] xl:max-h-[calc(100dvh-20rem)]"
              />
            </Card>
          )}
        </div>
      )}

      {selected && (
        <ConfirmDialog
          open={isRemoveOpen}
          onOpenChange={setIsRemoveOpen}
          title={`Delete ${selected.name}?`}
          text="The encounter and everything recorded in it are deleted. There is no undo."
          action="Delete encounter"
          onConfirm={() => removeEncounter(selected.id)}
        />
      )}
    </PageShell>
  );
}
