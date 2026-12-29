"use client";

import { Suspense, useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Button, Card, Checkbox, cn, Dialog, DialogClose, DialogContent, DialogTitle, Input, PageShell, Skeleton } from "../components/ui";
import { PartyRow } from "../components/PartyRow";
import { PcDetails } from "../components/PcDetails";
import { useAppStore } from "../lib/store/appStore";
import { DEFAULT_SKILL_PROFICIENCIES, getProficiencyBonus } from "../lib/engine/pcEngine";
import { getPartyPcs, getUnplacedPcs } from "../lib/engine/campaignSelectors";
import { useCampaignPlayers } from "../lib/player/useCampaignPlayers";
import { CharacterPlayer } from "../components/CharacterPlayer";
import { InviteLink } from "../components/InviteLink";
import type { Pc } from "../lib/models/types";
import { Download, Plus } from "lucide-react";

function parseDndBeyondId(input: string): string | null {
  const trimmed = input.trim();
  if (/^\d+$/.test(trimmed)) return trimmed;
  const match = trimmed.match(/\/characters?\/(\d+)/);
  return match ? match[1] : null;
}

const EMPTY_FORM = {
  name: "",
  playerName: "",
  className: "",
  race: "",
  level: "1",
  maxHp: "",
  ac: "",
  imageUrl: "",
};

export default function PartyPage() {
  return (
    <Suspense>
      <Party />
    </Suspense>
  );
}

function Party() {
  const { state, addPc, updatePc, removePc, addCampaignMember } = useAppStore();
  const campaignId = state.activeCampaignId;
  const party = getPartyPcs(state, campaignId);
  const unplaced = getUnplacedPcs(state);
  const { players, playerOf, assign, error: playersError } = useCampaignPlayers(campaignId);
  const partyPlayerIds = new Set(party.map((pc) => playerOf(pc.id)?.user_id));
  const waiting = players?.filter((p) => !partyPlayerIds.has(p.user_id)) ?? [];
  const [mounted, setMounted] = useState(false);
  // A character that is gone falls back to the first one.
  const linkedId = useSearchParams().get("id");
  const [pickedId, setPickedId] = useState<string | null>(null);
  const wantedId = pickedId ?? linkedId;
  const selected = party.find((pc) => pc.id === wantedId) ?? party[0] ?? null;
  const detailsRef = useRef<HTMLDivElement>(null);
  const [isImportOpen, setIsImportOpen] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [isAddOpen, setIsAddOpen] = useState(false);
  const [dndInput, setDndInput] = useState("");
  const [dndLoading, setDndLoading] = useState(false);
  const [dndStatus, setDndStatus] = useState<{ ok: boolean; msg: string } | null>(null);
  const [persistImportedPc, setPersistImportedPc] = useState(true);
  const [dndSyncing, setDndSyncing] = useState(false);
  const [dndSyncStatus, setDndSyncStatus] = useState<{ ok: boolean; msg: string } | null>(null);

  useEffect(() => { setMounted(true); }, []);

  const handleDndImport = async () => {
    const characterId = parseDndBeyondId(dndInput);
    if (!characterId) {
      setDndStatus({ ok: false, msg: "Enter a character ID (e.g. 144304045) or a dndbeyond.com/characters/… URL." });
      return;
    }
    setDndLoading(true);
    setDndStatus(null);
    try {
      const res = await fetch(`/api/import-dndbeyond?id=${characterId}`);
      const json = await res.json() as { pc?: Omit<Pc, "id">; error?: string };
      if (!res.ok || json.error) {
        setDndStatus({ ok: false, msg: json.error ?? `HTTP ${res.status}` });
      } else if (json.pc) {
        addPc({
          ...json.pc,
          persistToCloud: persistImportedPc,
          importSource: "dndbeyond",
          importId: characterId,
        }, campaignId ?? undefined);
        setDndInput("");
        setDndStatus({
          ok: true,
          msg: `Imported "${json.pc.name}" (${json.pc.className} ${json.pc.level})${persistImportedPc ? "" : " — local only"}`,
        });
        setDndSyncStatus(null);
      }
    } catch {
      setDndStatus({ ok: false, msg: "Network error — is the dev server running?" });
    } finally {
      setDndLoading(false);
    }
  };

  const handleDndSyncAll = async () => {
    const importedPcs = party.filter(
      (pc) => pc.importSource === "dndbeyond" && pc.importId
    );
    if (importedPcs.length === 0) {
      setDndSyncStatus({ ok: false, msg: "No D&D Beyond imports to sync." });
      return;
    }
    setDndSyncing(true);
    setDndSyncStatus(null);
    const results = await Promise.allSettled(
      importedPcs.map(async (pc) => {
        const res = await fetch(`/api/import-dndbeyond?id=${pc.importId}`);
        const json = (await res.json()) as { pc?: Omit<Pc, "id">; error?: string };
        if (!res.ok || json.error || !json.pc) {
          throw new Error(json.error ?? `HTTP ${res.status}`);
        }
        updatePc(pc.id, {
          ...json.pc,
          persistToCloud: pc.persistToCloud ?? true,
          importSource: "dndbeyond",
          importId: pc.importId,
        });
      })
    );

    const failures = results.filter((r) => r.status === "rejected");
    const successCount = results.length - failures.length;
    if (failures.length === 0) {
      setDndSyncStatus({
        ok: true,
        msg: `Synced ${successCount} D&D Beyond character${successCount === 1 ? "" : "s"}.`,
      });
    } else {
      const lastFailure = failures[0];
      const errorMsg =
        lastFailure.status === "rejected" && lastFailure.reason instanceof Error
          ? lastFailure.reason.message
          : "Unknown error";
      setDndSyncStatus({
        ok: false,
        msg: `Synced ${successCount}/${results.length}. Last error: ${errorMsg}`,
      });
    }
    setDndSyncing(false);
  };

  const handleAdd = () => {
    if (!form.name.trim()) return;
    const level = Number(form.level) || 1;
    const maxHp = Number(form.maxHp) || 8;
    addPc({
      name: form.name.trim(),
      playerName: form.playerName.trim(),
      className: form.className.trim() || "Adventurer",
      race: form.race.trim(),
      background: "",
      alignment: "",
      experiencePoints: 0,
      level,
      ac: Number(form.ac) || 10,
      maxHp,
      currentHp: maxHp,
      tempHp: 0,
      hitDice: `${level}d8`,
      passivePerception: 10,
      abilities: { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 },
      proficiencyBonus: getProficiencyBonus(level),
      proficiencyBonusAuto: true,
      saveProficiencies: { str: false, dex: false, con: false, int: false, wis: false, cha: false },
      saveBonuses: { str: 0, dex: 0, con: 0, int: 0, wis: 0, cha: 0 },
      skills: {
        acrobatics: 0, animalHandling: 0, arcana: 0, athletics: 0,
        deception: 0, history: 0, insight: 0, intimidation: 0,
        investigation: 0, medicine: 0, nature: 0, perception: 0,
        performance: 0, persuasion: 0, religion: 0, sleightOfHand: 0,
        stealth: 0, survival: 0,
      },
      skillProficiencies: { ...DEFAULT_SKILL_PROFICIENCIES },
      speed: "30 ft.",
      senses: "",
      proficiencies: "",
      equipment: "",
      resources: [],
      notes: "",
      inspiration: false,
      conditions: [],
      visual: {
        fallback: "initials",
        imageUrl: form.imageUrl.trim() || undefined,
      },
    }, campaignId ?? undefined);
    setForm(EMPTY_FORM);
    setIsAddOpen(false);
  };

  const select = (id: string) => {
    setPickedId(id);
    // On narrow screens the details are below the list, so bring them into view.
    if (!window.matchMedia("(min-width: 80rem)").matches) {
      requestAnimationFrame(() => detailsRef.current?.scrollIntoView({ block: "start" }));
    }
  };

  const hasImports = party.some((pc) => pc.importSource === "dndbeyond" && pc.importId);

  return (
    <PageShell className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="mr-auto text-2xl font-semibold">Party</h1>
        {mounted && campaignId && <InviteLink campaignId={campaignId} label="Invite with a new character" />}
        <Button variant="outline" onClick={() => setIsImportOpen(true)}>
          <Download size={14} aria-hidden />
          <span className="ml-1.5">Import</span>
        </Button>
        {hasImports && (
          <Button variant="outline" onClick={handleDndSyncAll} disabled={dndSyncing || dndLoading}>
            {dndSyncing ? "Syncing…" : "Sync imported"}
          </Button>
        )}
        <Button onClick={() => setIsAddOpen(true)}>
          <Plus size={14} aria-hidden />
          <span className="ml-1.5">Add character</span>
        </Button>
      </div>

      {dndSyncStatus && <Status {...dndSyncStatus} />}
      {mounted && waiting.length > 0 && (
        <p className="text-sm">
          Joined without a character: {waiting.map((p) => p.display_name).join(", ")}
        </p>
      )}
      {playersError && <p role="alert" className="text-sm text-accent">{playersError}</p>}

      <div className="grid items-start gap-4 xl:grid-cols-2">
        <Card>
          {!mounted ? (
            // Placeholders prevent a layout flash while localStorage hydrates
            <div className="space-y-2">
              <Skeleton className="h-14 w-full" />
              <Skeleton className="h-14 w-full" />
            </div>
          ) : party.length === 0 ? (
            <div className="py-4 text-center">
              <p className="font-bold">No characters in this campaign yet</p>
              <p className="mt-1 text-sm text-muted">
                Add one, import it from D&amp;D Beyond, or invite a player who makes their own.
              </p>
            </div>
          ) : (
            <ul className="-mx-2 -my-1 space-y-0.5">
              {party.map((pc) => (
                <li key={pc.id}>
                  <button
                    type="button"
                    aria-pressed={pc.id === selected?.id}
                    onClick={() => select(pc.id)}
                    className={cn(
                      "block w-full rounded-lg text-left",
                      pc.id === selected?.id
                        ? "bg-surface-strong shadow-[inset_0_0_0_2px_var(--accent)]"
                        : "hover:bg-surface-strong"
                    )}
                  >
                    <PartyRow pc={pc} playerName={playerOf(pc.id)?.display_name ?? pc.playerName} />
                  </button>
                </li>
              ))}
            </ul>
          )}
          {mounted && unplaced.length > 0 && campaignId && (
            <div className="mt-4 space-y-2 border-t border-line pt-3">
              <p className="text-sm text-muted">Not in a campaign. Click one to add it here.</p>
              <div className="flex flex-wrap gap-2">
                {unplaced.map((pc) => (
                  <Button
                    key={pc.id}
                    variant="outline"
                    onClick={() => addCampaignMember(campaignId, pc.id)}
                    aria-label={`Add ${pc.name} to this campaign`}
                  >
                    <Plus size={14} aria-hidden />
                    <span className="ml-1">{pc.name}</span>
                  </Button>
                ))}
              </div>
            </div>
          )}
        </Card>

        {mounted && selected && (
          <div ref={detailsRef} className="scroll-mt-[calc(var(--bar-height)+0.75rem)]">
            <Card>
              <PcDetails
                key={selected.id}
                pc={selected}
                player={
                  campaignId && (
                    <CharacterPlayer
                      pc={selected}
                      campaignId={campaignId}
                      players={players}
                      player={playerOf(selected.id)}
                      onAssign={assign}
                    />
                  )
                }
                onUpdate={(updates) => updatePc(selected.id, updates)}
                onRemove={() => removePc(selected.id)}
              />
            </Card>
          </div>
        )}
      </div>

      <Dialog open={isAddOpen} onOpenChange={setIsAddOpen}>
        <DialogContent aria-describedby={undefined}>
          <DialogTitle>Add character</DialogTitle>
          <div className="mt-3 space-y-4">
          {/* Identity fields */}
          <div>
            <p className="mb-1 text-sm font-bold">Identity</p>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {(
                [
                  { key: "name", label: "Name *" },
                  { key: "playerName", label: "Player" },
                  { key: "className", label: "Class" },
                  { key: "race", label: "Race" },
                ] as { key: keyof typeof EMPTY_FORM; label: string }[]
              ).map(({ key, label }) => (
                <label key={key} className="flex flex-col gap-1">
                  <span className="text-xs text-muted">{label}</span>
                  <Input
                    value={form[key]}
                    onChange={(e) => setForm((f) => ({ ...f, [key]: e.target.value }))}
                    onKeyDown={(e) => e.key === "Enter" && handleAdd()}
                  />
                </label>
              ))}
            </div>
          </div>
          {/* Stats fields */}
          <div>
            <p className="mb-1 text-sm font-bold">Stats</p>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {(
                [
                  { key: "level", label: "Level" },
                  { key: "maxHp", label: "Max HP" },
                  { key: "ac", label: "AC" },
                  { key: "imageUrl", label: "Image URL" },
                ] as { key: keyof typeof EMPTY_FORM; label: string }[]
              ).map(({ key, label }) => (
                <label key={key} className="flex flex-col gap-1">
                  <span className="text-xs text-muted">{label}</span>
                  <Input
                    type={key === "imageUrl" ? "text" : "number"}
                    value={form[key]}
                    onChange={(e) => setForm((f) => ({ ...f, [key]: e.target.value }))}
                    onKeyDown={(e) => e.key === "Enter" && handleAdd()}
                  />
                </label>
              ))}
            </div>
          </div>
            <div className="flex justify-end gap-2">
              <DialogClose asChild><Button variant="outline">Cancel</Button></DialogClose>
              <Button onClick={handleAdd} disabled={!form.name.trim()}>Add character</Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={isImportOpen} onOpenChange={setIsImportOpen}>
        <DialogContent maxWidth="lg" aria-describedby={undefined}>
          <DialogTitle>Import from D&amp;D Beyond</DialogTitle>
        <p className="mt-1 text-xs text-muted">
          Paste a character ID or full dndbeyond.com/characters/… URL. The character must have public sharing enabled.
        </p>
        <div className="mt-3 flex gap-2 items-center">
          <Input
            placeholder="144304045 or dndbeyond.com/characters/…"
            value={dndInput}
            onChange={(e) => { setDndInput(e.target.value); setDndStatus(null); }}
            onKeyDown={(e) => e.key === "Enter" && !dndLoading && handleDndImport()}
            disabled={dndLoading}
          />
          <Button onClick={handleDndImport} disabled={dndLoading || !dndInput.trim()}>
            {dndLoading ? "Importing…" : "Import"}
          </Button>
        </div>
        <label className="mt-3 flex items-center gap-2 text-xs text-muted">
          <Checkbox
            checked={persistImportedPc}
            onChange={(e) => setPersistImportedPc(e.target.checked)}
            disabled={dndLoading}
          />
          <span>Save to the cloud, so it follows you to other devices</span>
        </label>
          {dndStatus && <Status {...dndStatus} />}
          <div className="mt-4 flex justify-end">
            <DialogClose asChild><Button variant="outline">Close</Button></DialogClose>
          </div>
        </DialogContent>
      </Dialog>
    </PageShell>
  );
}

const Status = ({ ok, msg }: { ok: boolean; msg: string }) => (
  <p role="status" className={cn("mt-2 text-sm", ok ? "text-[var(--hp-full)]" : "text-[var(--hp-low)]")}>
    {msg}
  </p>
);
