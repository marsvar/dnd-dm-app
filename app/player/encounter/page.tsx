"use client";

/**
 * /player/encounter — Live encounter view for a player.
 *
 * Shows:
 *  - Round + active turn banner
 *  - Initiative order with HP masked for non-PC participants
 *    (monsters/NPCs show a colour-coded Pill instead of numbers)
 *  - Player's own combatant card (HP, conditions — read-only during live combat)
 *  - AttackRoller: attack + damage for weapons on the Pc sheet, by app or own dice
 *  - DeathSavePanel: interactive circles when currentHp ≤ 0
 *
 * Players cannot read the encounter itself. They get the snapshot in
 * campaign_player_view, where enemy HP is already masked. The local encounter is
 * only there when the DM opens this page on their own device.
 */

import { useMemo, useState } from "react";
import { useAppStore } from "../../lib/store/appStore";
import { usePlayerSession } from "../../lib/store/usePlayerSession";
import { useCampaignPlayerView } from "../../lib/player/useCampaignPlayerView";
import { cueClass } from "../../lib/player/playerCue";
import { useRecordRoll, type PlayerRoll } from "../../lib/player/useRecordRoll";
import { useSendAttack } from "../../lib/player/useSendAttack";
import { PlayerShell } from "../../components/PlayerShell";
import { Button, Card, HpBar, ConditionChip, Input, Pill, cn } from "../../components/ui";
import { ParticipantAvatar } from "../../components/ParticipantAvatar";
import type { DeathSaves, ParticipantVisual } from "../../lib/models/types";
import { attackFromWeapon, rollsOf } from "../../lib/engine/attacks";
import { AttackRoller } from "../../components/AttackRoller";
import { DiceRoll } from "../../components/DiceRoll";
import { Dices, Shield, Swords } from "lucide-react";

// ------------------------------------------------------------------
// HP masking helper — returns a tone + label for enemy/NPC combatants
// ------------------------------------------------------------------
function hpTier(
  current: number | null,
  max: number | null
): { label: string; tone: "accent" | "neutral" } {
  if (current === null || max === null || max <= 0)
    return { label: "Unknown", tone: "neutral" };
  if (current <= 0) return { label: "Down", tone: "accent" };
  const pct = current / max;
  if (pct <= 0.25) return { label: "Critical", tone: "accent" };
  if (pct <= 0.5) return { label: "Bloodied", tone: "neutral" };
  return { label: "Healthy", tone: "neutral" };
}

type ParticipantView = {
  id: string;
  name: string;
  kind: "pc" | "monster" | "npc";
  initiative: number | null;
  currentHp: number | null;
  maxHp: number | null;
  tempHp: number | null;
  conditions: string[];
  hpTier?: "Healthy" | "Bloodied" | "Critical" | "Down" | "Unknown";
  refId?: string;
  visual?: ParticipantVisual;
  deathSaves: DeathSaves | null;
};

export default function PlayerEncounterPage() {
  const { selectedPcId, campaignId } = usePlayerSession();
  const { state, dispatchEncounterEvent, updatePc } = useAppStore();
  const { payload: snapshot, status, cues } = useCampaignPlayerView(campaignId);
  const encounters = state.encounters;

  // Find the running encounter scoped to the player's campaign (if set),
  // or fall back to any running encounter for backwards-compatibility.
  const localEncounter = useMemo(() => {
    if (campaignId) {
      return encounters.find((e) => e.campaignId === campaignId && e.isRunning) ?? null;
    }
    return encounters.find((e) => e.isRunning) ?? null;
  }, [encounters, campaignId]);

  const hasSnapshot = Boolean(snapshot);
  const snapshotEncounter = hasSnapshot ? snapshot?.active_encounter ?? null : null;
  const statusMessage =
    !campaignId
      ? null
      : status === "loading" && !snapshot
        ? "Connecting to live updates..."
        : status === "stale"
          ? "Live updates may be outdated."
          : status === "paused" && snapshot
            ? "Live updates paused."
            : null;

  const statusBanner = statusMessage ? (
    <Card className="mb-4 border-amber-200 bg-amber-50 text-xs text-amber-700">
      {statusMessage}
    </Card>
  ) : null;

  const encounterRound = snapshotEncounter?.round ?? localEncounter?.round ?? 1;
  const activeParticipantId =
    snapshotEncounter?.active_participant_id ?? localEncounter?.activeParticipantId ?? null;

  const participantViews = useMemo<ParticipantView[]>(() => {
    if (hasSnapshot && snapshot) {
      const localById = new Map(
        (localEncounter?.participants ?? []).map((p) => [p.id, p])
      );
      return (snapshot.participants ?? []).map((p) => {
        const local = localById.get(p.id);
        if (p.kind === "pc") {
          return {
            id: p.id,
            name: p.name,
            kind: "pc",
            initiative: p.initiative,
            currentHp: p.current_hp ?? null,
            maxHp: p.max_hp ?? null,
            tempHp: p.temp_hp ?? null,
            conditions: p.conditions ?? [],
            refId: p.pc_id ?? local?.refId,
            visual: p.visual ?? local?.visual,
            deathSaves: local?.deathSaves ?? null,
          };
        }
        return {
          id: p.id,
          name: p.name,
          kind: p.kind,
          initiative: p.initiative,
          currentHp: null,
          maxHp: null,
          tempHp: null,
          conditions: [],
          hpTier: p.hp_tier,
          visual: p.visual ?? local?.visual,
          deathSaves: null,
        };
      });
    }
    return (localEncounter?.participants ?? []).map((p) => ({
      id: p.id,
      name: p.name,
      kind: p.kind,
      initiative: p.initiative,
      currentHp: p.currentHp ?? null,
      maxHp: p.maxHp ?? null,
      tempHp: p.tempHp ?? null,
      conditions: p.conditions ?? [],
      refId: p.refId,
      visual: p.visual,
      deathSaves: p.deathSaves ?? null,
    }));
  }, [hasSnapshot, snapshot, localEncounter]);

  // Resolve player's own participant (match by refId → selectedPcId)
  const myParticipant = useMemo(() => {
    if (!selectedPcId) return null;
    return (
      participantViews.find((p) => p.kind === "pc" && p.refId === selectedPcId) ??
      null
    );
  }, [participantViews, selectedPcId]);

  // Canonical Pc record — source of weapon and spellcasting data
  const myPc = useMemo(
    () => state.pcs.find((p) => p.id === selectedPcId) ?? null,
    [state.pcs, selectedPcId]
  );
  const recordRoll = useRecordRoll(myPc, localEncounter?.id ?? null, campaignId);

  const sendAttack = useSendAttack({
    campaignId, pcId: selectedPcId, encounterId: snapshotEncounter?.id ?? null,
  });

  // Sorted initiative order
  const sorted = useMemo(() => {
    if (participantViews.length === 0) return [];
    return [...participantViews].sort((a, b) => {
      if (a.initiative === null) return 1;
      if (b.initiative === null) return -1;
      return b.initiative - a.initiative;
    });
  }, [participantViews]);

  // Resolve active participant name
  const activeName = useMemo(() => {
    if (!activeParticipantId) return null;
    return participantViews.find((p) => p.id === activeParticipantId)?.name ?? null;
  }, [participantViews, activeParticipantId]);

  // Early returns must stay below every hook so hook order is stable when combat starts.
  if (snapshot && snapshotEncounter === null) {
    return (
      <PlayerShell realtimeStatus={snapshot || status === "loading" ? status : null}>
        {statusBanner}
        <div className="flex flex-col items-center justify-center py-20 text-center">
          <Swords size={40} className="mb-4 text-muted" strokeWidth={1.2} />
          <p className="text-lg font-semibold text-foreground">No active encounter</p>
          <p className="mt-1 text-sm text-muted">
            Your DM hasn&apos;t started combat yet. Stand by.
          </p>
        </div>
      </PlayerShell>
    );
  }

  if (!snapshot && !localEncounter) {
    return (
      <PlayerShell realtimeStatus={snapshot || status === "loading" ? status : null}>
        {statusBanner}
        <div className="flex flex-col items-center justify-center py-20 text-center">
          <Swords size={40} className="mb-4 text-muted" strokeWidth={1.2} />
          <p className="text-lg font-semibold text-foreground">No active encounter</p>
          <p className="mt-1 text-sm text-muted">
            Your DM hasn&apos;t started combat yet. Stand by.
          </p>
        </div>
      </PlayerShell>
    );
  }

  const isMyTurn =
    activeParticipantId !== null && myParticipant?.id === activeParticipantId;

  // Enemies first. Only what the initiative list already shows, so never AC or enemy HP.
  const targets = sorted
    .filter((p) => p.id !== myParticipant?.id)
    .sort((a, b) => Number(b.kind === "monster") - Number(a.kind === "monster"))
    .map((p) => {
      const state = p.hpTier ?? hpTier(p.currentHp, p.maxHp).label;
      return { id: p.id, name: p.name, ac: null, detail: p.kind === "monster" ? state : "", isDown: p.kind !== "pc" && state === "Down" };
    });

  const atZeroHp = myParticipant !== null && (myParticipant.currentHp ?? 1) <= 0;

  return (
    <PlayerShell realtimeStatus={snapshot || status === "loading" ? status : null}>
      {statusBanner}
      {/* Round / turn banner */}
      <Card
        className={cn(
          "mb-4 text-center transition-all",
          isMyTurn && "border-accent shadow-[0_0_0_2px_var(--accent)]"
        )}
      >
        <p className="text-xs uppercase tracking-[0.3em] text-muted">
          Round {encounterRound}
        </p>
        {activeName ? (
          <p
            className={cn(
              "mt-1 text-lg font-bold",
              isMyTurn ? "text-accent" : "text-foreground"
            )}
          >
            {isMyTurn ? "⚔ Your turn!" : `${activeName}'s turn`}
          </p>
        ) : (
          <p className="mt-1 text-sm text-muted">Waiting for initiative…</p>
        )}
      </Card>

      {/* My combatant card */}
      {myParticipant && (
        <Card className="mb-4 border-accent/30">
          <div className="mb-2 flex items-center gap-3">
            <Shield size={16} className="text-accent" />
            <span className="text-xs font-semibold uppercase tracking-[0.2em] text-accent">
              You
            </span>
          </div>
          <div className="flex items-center gap-3">
            <ParticipantAvatar
              name={myParticipant.name}
              visual={myParticipant.visual}
              size="md"
            />
            <div className="min-w-0 flex-1">
              <p className="font-semibold text-foreground">{myParticipant.name}</p>
              <p className="text-sm text-muted">
                HP {myParticipant.currentHp ?? "—"} / {myParticipant.maxHp ?? "—"}
                {myParticipant.tempHp ? (
                  <span className="ml-1 text-cyan-400">
                    +{myParticipant.tempHp}
                  </span>
                ) : null}
              </p>
            </div>
            <div className="text-right">
              <p className="text-xs text-muted">Initiative</p>
              <p className="font-bold text-foreground">
                {myParticipant.initiative ?? "—"}
              </p>
            </div>
          </div>

          <HpBar
            current={myParticipant.currentHp ?? 0}
            max={myParticipant.maxHp ?? 1}
            className="mt-3 h-2"
          />

          {myParticipant.conditions.length > 0 && (
            <div className="mt-3 flex flex-wrap gap-1.5">
              {myParticipant.conditions.map((c) => (
                <ConditionChip key={c} label={c} />
              ))}
            </div>
          )}

          {/* Death save tracker — visible when at 0 HP */}
          {atZeroHp && (
            <DeathSavePanel
              deathSaves={
                myParticipant.deathSaves ??
                myPc?.deathSaves ?? { successes: 0, failures: 0, stable: false }
              }
              onSave={(ds) => {
                if (!selectedPcId) return;
                if (!localEncounter) {
                  updatePc(selectedPcId, { deathSaves: ds });
                  return;
                }
                dispatchEncounterEvent(localEncounter.id, {
                  t: "DEATH_SAVES_SET",
                  participantId: myParticipant.id,
                  pcId: selectedPcId,
                  value: ds,
                });
              }}
            />
          )}

          {/* Weapon roll panel — only shown when PC has weapons */}
          {myPc && myPc.weapons.length > 0 && (
            <div className="mt-3 border-t border-black/10 pt-3">
              <p className="mb-2 text-xs font-semibold uppercase tracking-[0.2em] text-muted">
                <Swords size={12} className="mr-1 inline" />
                Weapons
              </p>
              <AttackRoller
                attacks={myPc.weapons.map(attackFromWeapon)}
                targets={targets}
                saveLabel={localEncounter ? "Save roll" : "Send to DM"}
                onAttack={(result) => {
                  rollsOf(result).forEach(recordRoll);
                  // The DM's own device already has the encounter.
                  if (!localEncounter) void sendAttack.send(result);
                }}
              />
              <div role="status" className="mt-2 min-h-6 text-sm text-muted">
                {sendAttack.status === "sending" && "Sending to your DM…"}
                {sendAttack.status === "sent" && "Sent to your DM."}
                {sendAttack.status === "failed" && (
                  <span className="flex items-center gap-2 font-semibold text-hp-low">
                    Your DM did not get the attack.
                    <Button variant="outline" className="min-h-11" onClick={sendAttack.retry}>Send again</Button>
                  </span>
                )}
              </div>
            </div>
          )}
        </Card>
      )}

      {/* Initiative order */}
      <p className="mb-2 text-xs uppercase tracking-[0.25em] text-muted">
        Initiative Order
      </p>
      <ul className="flex flex-col gap-2">
        {sorted.map((p) => {
          const isMine = p.id === myParticipant?.id;
          const isActive = p.id === activeParticipantId;
          const cueActive = cues.participantIds.includes(p.id);
          return (
            <InitiativeRow
              key={p.id}
              participant={p}
              isMine={isMine}
              isActive={isActive}
              cueActive={cueActive}
            />
          );
        })}
      </ul>

      {/* Player roll section */}
      {myPc && <RollSection onRecord={recordRoll} />}
    </PlayerShell>
  );
}

// ---------------------------------------------------------------------------
// Death save panel
// ---------------------------------------------------------------------------
function DeathSavePanel({
  deathSaves,
  onSave,
}: {
  deathSaves: DeathSaves;
  onSave: (ds: DeathSaves) => void;
}) {
  const { successes, failures, stable } = deathSaves;

  if (stable || successes >= 3) {
    return (
      <div className="mt-3 rounded-xl border border-green-200 bg-green-50 px-3 py-2 text-center text-sm font-semibold text-green-700">
        ✓ Stable
      </div>
    );
  }
  if (failures >= 3) {
    return (
      <div className="mt-3 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-center text-sm font-semibold text-red-700">
        ✗ Death
      </div>
    );
  }

  /** Click circle i: fills up to i if empty, or clears from i onward if already filled. */
  const handleCircle = (type: "success" | "failure", i: number) => {
    const current = type === "success" ? successes : failures;
    const next = Math.max(0, Math.min(3, i < current ? i : i + 1));
    if (type === "success") {
      onSave({ successes: next, failures, stable: next >= 3 });
    } else {
      onSave({ successes, failures: next, stable });
    }
  };

  return (
    <div className="mt-3 rounded-xl border border-black/10 bg-surface-strong px-3 py-2">
      <p className="mb-2 text-center text-[0.65rem] font-semibold uppercase tracking-[0.2em] text-muted">
        Death Saves
      </p>
      <div className="flex items-center justify-center gap-6">
        {/* Successes */}
        <div className="flex flex-col items-center gap-1">
          <span className="text-[0.65rem] font-semibold uppercase text-green-600">Success</span>
          <div className="flex gap-2">
            {Array.from({ length: 3 }, (_, i) => (
              <button
                key={i}
                type="button"
                onClick={() => handleCircle("success", i)}
                className={cn(
                  "h-5 w-5 rounded-full border-2 transition-colors",
                  i < successes
                    ? "border-green-500 bg-green-500"
                    : "border-black/20 bg-transparent hover:border-green-400"
                )}
                aria-label={`Death save success ${i + 1}`}
              />
            ))}
          </div>
        </div>
        {/* Failures */}
        <div className="flex flex-col items-center gap-1">
          <span className="text-[0.65rem] font-semibold uppercase text-red-500">Failure</span>
          <div className="flex gap-2">
            {Array.from({ length: 3 }, (_, i) => (
              <button
                key={i}
                type="button"
                onClick={() => handleCircle("failure", i)}
                className={cn(
                  "h-5 w-5 rounded-full border-2 transition-colors",
                  i < failures
                    ? "border-red-500 bg-red-500"
                    : "border-black/20 bg-transparent hover:border-red-400"
                )}
                aria-label={`Death save failure ${i + 1}`}
              />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Initiative row
// ---------------------------------------------------------------------------
function InitiativeRow({
  participant: p,
  isMine,
  isActive,
  cueActive,
}: {
  participant: ParticipantView;
  isMine: boolean;
  isActive: boolean;
  cueActive: boolean;
}) {
  const showHp = p.kind === "pc";
  const tier = p.hpTier
    ? {
        label: p.hpTier,
        tone: (p.hpTier === "Critical" || p.hpTier === "Down" ? "accent" : "neutral") as
          | "accent"
          | "neutral",
      }
    : hpTier(p.currentHp, p.maxHp);

  return (
    <li
      className={cn(
        "flex items-center gap-3 rounded-2xl border px-4 py-3 transition-all",
        isActive
          ? "border-accent bg-accent/5"
          : "border-black/10 bg-surface",
        isMine && !isActive && "border-accent/30",
        cueClass(cueActive)
      )}
    >
      {/* Initiative bubble */}
      <div
        className={cn(
          "flex h-8 w-8 shrink-0 items-center justify-center rounded-full border text-xs font-bold",
          isActive
            ? "border-accent bg-accent text-white"
            : "border-black/10 bg-surface-strong text-muted"
        )}
      >
        {p.initiative ?? "—"}
      </div>

      <ParticipantAvatar name={p.name} visual={p.visual} size="sm" />

      {/* Name */}
      <div className="min-w-0 flex-1">
        <p
          className={cn(
            "truncate text-sm font-semibold",
            isActive ? "text-accent" : "text-foreground"
          )}
        >
          {p.name}
          {isMine && (
            <span className="ml-1.5 text-xs font-normal text-muted">(you)</span>
          )}
        </p>
        {p.conditions.length > 0 && (
          <div className="mt-0.5 flex flex-wrap gap-1">
            {p.conditions.map((c: string) => (
              <span
                key={c}
                className="rounded-full px-1.5 py-0 text-[10px] font-semibold"
                style={{
                  backgroundColor: "var(--condition-bg)",
                  color: "var(--condition-fg)",
                }}
              >
                {c}
              </span>
            ))}
          </div>
        )}
      </div>

      {/* HP display — full for PCs, masked for enemies */}
      <div className="shrink-0 text-right">
        {showHp ? (
          <div className="flex flex-col items-end gap-0.5">
            <span className="text-xs font-semibold text-foreground">
              {p.currentHp ?? "—"} / {p.maxHp ?? "—"}
            </span>
            <HpBar
              current={p.currentHp ?? 0}
              max={p.maxHp ?? 1}
              className="w-16"
            />
          </div>
        ) : (
          <Pill
            label={tier.label}
            tone={tier.tone}
            className={cn(
              tier.label === "Down" && "bg-red-100 text-red-600",
              tier.label === "Critical" && "bg-orange-100 text-orange-600",
              tier.label === "Bloodied" && "bg-yellow-100 text-yellow-700",
              tier.label === "Healthy" && "bg-green-100 text-green-700"
            )}
          />
        )}
      </div>
    </li>
  );
}

// ---------------------------------------------------------------------------
// Roll section — player records a roll into the encounter event log
// ---------------------------------------------------------------------------
function RollSection({ onRecord }: { onRecord: (roll: PlayerRoll) => void }) {
  const [context, setContext] = useState("");
  const [mode, setMode] = useState<"digital" | "manual">("digital");
  const [manualValue, setManualValue] = useState("");
  const [lastRoll, setLastRoll] = useState<number | null>(null);
  const [rollCount, setRollCount] = useState(0);
  const [pendingConfirm, setPendingConfirm] = useState(false);

  function rollD20() {
    const result = Math.floor(Math.random() * 20) + 1;
    setLastRoll(result);
    setRollCount((n) => n + 1);
    setPendingConfirm(true);
  }

  function confirmRoll(total: number, rawMode: "digital" | "manual") {
    onRecord({
      mode: rawMode,
      context: context.trim() || "Roll",
      formula: "1d20",
      rawRolls: [total],
      total,
    });
    setContext("");
    setManualValue("");
    setLastRoll(null);
    setPendingConfirm(false);
  }

  return (
    <div className="mt-6">
      <div className="mb-2 flex items-center gap-2">
        <Dices size={14} className="text-muted" />
        <p className="text-xs uppercase tracking-[0.25em] text-muted">Your rolls</p>
      </div>
      <Card className="space-y-3">
        {/* Context label */}
        <Input
          placeholder="What are you rolling? (optional)"
          value={context}
          onChange={(e) => setContext(e.target.value)}
        />

        {/* Mode toggle */}
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => { setMode("digital"); setLastRoll(null); setPendingConfirm(false); }}
            className={cn(
              "flex-1 rounded-full border py-1.5 text-xs font-semibold transition",
              mode === "digital"
                ? "border-accent bg-accent/10 text-accent"
                : "border-black/10 text-muted hover:border-accent/50"
            )}
          >
            Roll d20 for me
          </button>
          <button
            type="button"
            onClick={() => { setMode("manual"); setLastRoll(null); setPendingConfirm(false); }}
            className={cn(
              "flex-1 rounded-full border py-1.5 text-xs font-semibold transition",
              mode === "manual"
                ? "border-accent bg-accent/10 text-accent"
                : "border-black/10 text-muted hover:border-accent/50"
            )}
          >
            Enter result
          </button>
        </div>

        {/* Digital mode */}
        {mode === "digital" && (
          <div className="space-y-2">
            {pendingConfirm && lastRoll !== null ? (
              <div className="flex items-center gap-3">
                <DiceRoll key={rollCount} dice={[{ sides: 20, value: lastRoll }]} className="shrink-0" />
                <div className="flex flex-1 gap-2">
                  <Button className="flex-1 text-xs" onClick={() => confirmRoll(lastRoll, "digital")}>
                    Record
                  </Button>
                  <Button variant="ghost" className="text-xs" onClick={rollD20}>
                    Reroll
                  </Button>
                </div>
              </div>
            ) : (
              <Button className="w-full" onClick={rollD20}>
                Roll d20
              </Button>
            )}
          </div>
        )}

        {/* Manual mode */}
        {mode === "manual" && (
          <div className="flex gap-2">
            <Input
              type="number"
              min={1}
              max={30}
              placeholder="Result"
              value={manualValue}
              onChange={(e) => setManualValue(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  const v = Number(manualValue);
                  if (v > 0) confirmRoll(v, "manual");
                }
              }}
              className="flex-1"
            />
            <Button
              className="shrink-0"
              onClick={() => {
                const v = Number(manualValue);
                if (v > 0) confirmRoll(v, "manual");
              }}
            >
              Record
            </Button>
          </div>
        )}
      </Card>
    </div>
  );
}
