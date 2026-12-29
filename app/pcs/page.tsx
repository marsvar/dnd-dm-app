"use client";

import { useEffect, useState } from "react";
import { Button, Checkbox, Input, PageShell, SectionTitle, Skeleton } from "../components/ui";
import { PcCard } from "../components/PcCard";
import { useAppStore } from "../lib/store/appStore";
import { DEFAULT_SKILL_PROFICIENCIES, getProficiencyBonus } from "../lib/engine/pcEngine";
import { getPartyPcs, getUnplacedPcs } from "../lib/engine/campaignSelectors";
import { useCampaignPlayers } from "../lib/player/useCampaignPlayers";
import { CharacterPlayer } from "../components/CharacterPlayer";
import { InviteLink } from "../components/InviteLink";
import type { Pc } from "../lib/models/types";
import { ChevronDown, Plus } from "lucide-react";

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
  const { state, addPc, updatePc, removePc, addCampaignMember } = useAppStore();
  const campaignId = state.activeCampaignId;
  const party = getPartyPcs(state, campaignId);
  const unplaced = getUnplacedPcs(state);
  const { players, playerOf, assign, error: playersError } = useCampaignPlayers(campaignId);
  const partyPlayerIds = new Set(party.map((pc) => playerOf(pc.id)?.user_id));
  const waiting = players?.filter((p) => !partyPlayerIds.has(p.user_id)) ?? [];
  const [mounted, setMounted] = useState(false);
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
  };

  const handleUpdate = (id: string) => (updates: Partial<Pc>) => {
    updatePc(id, updates);
  };

  return (
    <PageShell>
      {/* Header row: title + add toggle */}
      <div className="flex items-center justify-between">
        <SectionTitle title="Party" subtitle="Player characters in your campaign." />
        <button
          onClick={() => setIsAddOpen((v) => !v)}
          className="flex items-center gap-1.5 rounded-full border border-black/10 bg-surface px-3.5 py-1.5 text-xs font-semibold uppercase tracking-[0.1em] text-muted transition-colors hover:border-accent hover:text-accent"
        >
          <span>{isAddOpen ? "Close" : "+ Add PC"}</span>
          <ChevronDown
            size={12}
            style={{
              display: "inline-block",
              transition: "transform 0.22s cubic-bezier(0.4,0,0.2,1)",
              transform: isAddOpen ? "rotate(180deg)" : "rotate(0deg)",
            }}
          />
        </button>
      </div>

      {/* Collapsible add form */}
      <div
        style={{
          overflow: "hidden",
          maxHeight: isAddOpen ? "24rem" : "0",
          opacity: isAddOpen ? 1 : 0,
          transition: "max-height 0.25s cubic-bezier(0.4,0,0.2,1), opacity 0.2s ease",
        }}
      >
        <div className="rounded-2xl border border-black/10 bg-surface p-5 space-y-4">
          {/* Identity fields */}
          <div>
            <p className="text-[0.6rem] uppercase tracking-[0.2em] text-muted mb-2">Identity</p>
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
            <p className="text-[0.6rem] uppercase tracking-[0.2em] text-muted mb-2">Stats</p>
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
          <Button onClick={handleAdd} disabled={!form.name.trim()}>Add PC</Button>
        </div>
      </div>

      {/* Players who still need a character, and an invite for new ones */}
      {mounted && campaignId && (
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-3">
            <InviteLink campaignId={campaignId} label="Invite with a new character" />
            <p className="text-sm text-muted">
              The player makes the character. To hand over one below, use its own invite.
            </p>
          </div>
          {waiting.length > 0 && (
            <p className="text-sm text-foreground">
              Joined without a character: {waiting.map((p) => p.display_name).join(", ")}
            </p>
          )}
          {playersError && <p role="alert" className="text-sm text-accent">{playersError}</p>}
        </div>
      )}

      {/* PC list */}
      <div className="space-y-6">
        {!mounted ? (
          // Skeleton placeholders prevent layout flash while localStorage hydrates
          <>
            <Skeleton className="h-24 w-full" />
            <Skeleton className="h-24 w-full" />
          </>
        ) : party.length === 0 ? (
          <div className="rounded-xl border border-black/10 bg-surface-strong px-5 py-8 text-center">
            <p className="text-sm font-medium text-foreground">No characters in this campaign yet</p>
            <p className="mt-1 text-sm text-muted">
              Use{" "}
              <button className="text-accent hover:underline" onClick={() => setIsAddOpen(true)}>
                Add PC
              </button>{" "}
              above or import from D&D Beyond below.
            </p>
          </div>
        ) : (
          party.map((pc) => (
            <PcCard
              key={pc.id}
              pc={pc}
              player={
                campaignId && (
                  <CharacterPlayer
                    pc={pc}
                    campaignId={campaignId}
                    players={players}
                    player={playerOf(pc.id)}
                    onAssign={assign}
                  />
                )
              }
              onUpdate={handleUpdate(pc.id)}
              onRemove={() => removePc(pc.id)}
            />
          ))
        )}
      </div>

      {mounted && unplaced.length > 0 && campaignId && (
        <div className="space-y-2">
          <p className="text-sm text-muted">Characters that are not in a campaign. Click one to add it here.</p>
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

      {/* D&D Beyond import */}
      <div className="border-t border-black/10 pt-6">
        <SectionTitle title="Import from D&D Beyond" />
        <p className="mt-1 text-xs text-muted">
          Paste a character ID or full dndbeyond.com/characters/… URL. The character must have public sharing enabled.
        </p>
        <div className="mt-3 flex gap-2 items-center">
          <Input
            className="max-w-xs"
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
          <span>Persist to database (sync across devices)</span>
        </label>
        {party.some((pc) => pc.importSource === "dndbeyond" && pc.importId) && (
          <div className="mt-3">
            <Button
              variant="outline"
              onClick={handleDndSyncAll}
              disabled={dndSyncing || dndLoading}
            >
              {dndSyncing ? "Syncing…" : "Sync imported PCs"}
            </Button>
          </div>
        )}
        {dndStatus && (
          <p className={`mt-2 text-xs ${dndStatus.ok ? "text-[var(--hp-full)]" : "text-[var(--hp-low)]"}`}>
            {dndStatus.msg}
          </p>
        )}
        {dndSyncStatus && (
          <p className={`mt-2 text-xs ${dndSyncStatus.ok ? "text-[var(--hp-full)]" : "text-[var(--hp-low)]"}`}>
            {dndSyncStatus.msg}
          </p>
        )}
      </div>
    </PageShell>
  );
}
