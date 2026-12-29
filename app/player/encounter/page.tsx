"use client";

/**
 * /player/encounter — Live encounter view for a player.
 *
 * Whose turn it is, your hit points and conditions always show at the top. Under it:
 * the initiative, your attacks and a d20, side by side on a wide screen and as tabs on
 * a phone. Monsters and NPCs show a rough state instead of hit points.
 *
 * Players cannot read the encounter itself. They get the snapshot in
 * campaign_player_view, where enemy HP is already masked. The local encounter is
 * only there when the DM opens this page on their own device.
 */

import { useEffect, useMemo, useRef, useState } from "react";
import { useAppStore } from "../../lib/store/appStore";
import { usePlayerSession } from "../../lib/store/usePlayerSession";
import { useCampaignPlayerView } from "../../lib/player/useCampaignPlayerView";
import { cueClass } from "../../lib/player/playerCue";
import { useRecordRoll } from "../../lib/player/useRecordRoll";
import { useSendAttack } from "../../lib/player/useSendAttack";
import { PlayerShell } from "../../components/PlayerShell";
import { Button, Card, ConditionChip, cn } from "../../components/ui";
import { ParticipantAvatar } from "../../components/ParticipantAvatar";
import type { DeathSaves, ParticipantVisual } from "../../lib/models/types";
import { attackFromWeapon, rollsOf, spellCastEvent } from "../../lib/engine/attacks";
import { changeSlotUse } from "../../lib/engine/spells";
import { AttackRoller } from "../../components/AttackRoller";
import { DeathSaveTracker } from "../../components/DeathSaveTracker";
import { PanelTabs } from "../../components/PanelTabs";
import { HitPoints, RowStat } from "../../components/PartyRow";
import { QuickRoll } from "../../components/QuickRoll";
import { Swords } from "lucide-react";

type Tier = "Healthy" | "Bloodied" | "Critical" | "Down" | "Unknown";

const TIER_CLASS: Record<Tier, string> = {
  Healthy: "bg-hp-full-bg text-hp-full",
  Bloodied: "bg-hp-mid-bg text-hp-mid",
  Critical: "bg-hp-low-bg text-hp-low",
  Down: "bg-hp-zero-bg text-hp-zero",
  Unknown: "bg-hp-zero-bg text-hp-zero",
};

/** What a player may know about the hit points of a monster or NPC. */
function hpTier(current: number | null, max: number | null): Tier {
  if (current === null || max === null || max <= 0) return "Unknown";
  if (current <= 0) return "Down";
  if (current / max <= 0.25) return "Critical";
  return current / max <= 0.5 ? "Bloodied" : "Healthy";
}

type Tab = "attack" | "order" | "roll";

type ParticipantView = {
  id: string;
  name: string;
  kind: "pc" | "monster" | "npc";
  initiative: number | null;
  currentHp: number | null;
  maxHp: number | null;
  tempHp: number | null;
  conditions: string[];
  hpTier?: Tier;
  refId?: string;
  visual?: ParticipantVisual;
  deathSaves: DeathSaves | null;
};

export default function PlayerEncounterPage() {
  const { selectedPcId, campaignId } = usePlayerSession();
  const { state, dispatchEncounterEvent, updatePc, reloadFromCloud } = useAppStore();
  const { payload: snapshot, status, cues } = useCampaignPlayerView(campaignId);
  const encounters = state.encounters;
  const [pickedTab, setPickedTab] = useState<Tab | null>(null);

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
  const me = useMemo(() => {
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

  const active = participantViews.find((p) => p.id === activeParticipantId) ?? null;

  const isMyTurn = activeParticipantId !== null && me?.id === activeParticipantId;

  // The DM may have changed the sheet since the last turn, such as giving a spell slot back.
  useEffect(() => {
    if (isMyTurn) void reloadFromCloud();
  }, [isMyTurn, reloadFromCloud]);

  const realtimeStatus = snapshot || status === "loading" ? status : null;

  // Early returns must stay below every hook so hook order is stable when combat starts.
  if (snapshot ? snapshotEncounter === null : !localEncounter) {
    return (
      <PlayerShell realtimeStatus={realtimeStatus}>
        <div className="flex flex-col items-center py-20 text-center">
          <Swords size={40} className="mb-4 text-muted" strokeWidth={1.2} aria-hidden />
          <h1 className="text-xl font-semibold">No fight right now</h1>
          <p className="mt-1 text-muted">This page opens the fight when your DM starts it.</p>
        </div>
      </PlayerShell>
    );
  }

  // Enemies first. Only what the initiative list already shows, so never AC or enemy HP.
  const targets = sorted
    .filter((p) => p.id !== me?.id)
    .sort((a, b) => Number(b.kind === "monster") - Number(a.kind === "monster"))
    .map((p) => {
      const state = p.hpTier ?? hpTier(p.currentHp, p.maxHp);
      return { id: p.id, name: p.name, ac: null, detail: p.kind === "monster" ? state : "", isDown: p.kind !== "pc" && state === "Down" };
    });

  const saveDeathSaves = (value: DeathSaves) => {
    if (!me || !selectedPcId) return;
    if (localEncounter) {
      dispatchEncounterEvent(localEncounter.id, {
        t: "DEATH_SAVES_SET", participantId: me.id, pcId: selectedPcId, value,
      });
    } else {
      updatePc(selectedPcId, { deathSaves: value });
    }
  };

  const attacks = myPc?.weapons.map(attackFromWeapon) ?? [];
  const hasSpells = (myPc?.spellcasting.spells?.length ?? 0) > 0;
  const canAct = attacks.length > 0 || hasSpells;
  const tabs: { id: Tab; label: string }[] = [
    ...(canAct ? [{ id: "attack" as const, label: hasSpells ? "Attack and cast" : "Attack" }] : []),
    { id: "order", label: "Initiative" },
    ...(myPc ? [{ id: "roll" as const, label: "Roll d20" }] : []),
  ];
  const tab = pickedTab ?? tabs[0].id;
  const pane = (id: Tab) => cn("animate-none", tab !== id && "max-lg:hidden");

  return (
    <PlayerShell realtimeStatus={realtimeStatus}>
      {/* Whose turn it is and how you are doing. Never behind a tab. */}
      <Card
        className={cn(
          "mb-3 grid gap-x-6 gap-y-2 p-3 lg:grid-cols-2 lg:items-center",
          isMyTurn && "border-accent shadow-[inset_0_0_0_1px_var(--accent)]"
        )}
      >
        <p role="status" className="flex items-baseline gap-3">
          <span className="shrink-0 text-muted">
            Round <b className="font-mono text-foreground">{encounterRound}</b>
          </span>
          <span className={cn("min-w-0 truncate text-xl font-bold", isMyTurn && "text-accent")}>
            {isMyTurn ? "Your turn" : active ? `${active.name}\u2019s turn` : "Waiting for initiative"}
          </span>
        </p>
        {me && (
          <div className="min-w-0">
            <div className="flex items-center gap-3">
              <ParticipantAvatar name={me.name} visual={me.visual} size="sm" />
              <span className="min-w-0 flex-1 truncate text-base font-bold">{me.name}</span>
              <RowStat label="Init" name="Initiative" value={me.initiative ?? "–"} />
              <span className="w-28 shrink-0"><HitPoints current={me.currentHp} max={me.maxHp} temp={me.tempHp} /></span>
            </div>
            {me.conditions.length > 0 && (
              <div className="mt-1.5 flex flex-wrap gap-1">
                {me.conditions.map((c) => <ConditionChip key={c} label={c} />)}
              </div>
            )}
            {(me.currentHp ?? 1) <= 0 && (
              <DeathSaveTracker name={me.name} value={me.deathSaves ?? myPc?.deathSaves} onChange={saveDeathSaves} />
            )}
          </div>
        )}
      </Card>

      <PanelTabs tabs={tabs} open={tab} onOpen={setPickedTab} className="mb-3 lg:hidden" />

      <div className="grid grid-cols-1 items-start gap-3 lg:grid-cols-2">
        <Card className={cn("p-1.5 lg:row-span-2", pane("order"))}>
          <h2 className="sr-only">Initiative</h2>
          <ul>
            {sorted.map((p) => (
              <InitiativeRow
                key={p.id}
                participant={p}
                isMine={p.id === me?.id}
                isActive={p.id === activeParticipantId}
                cueActive={cues.participantIds.includes(p.id)}
              />
            ))}
          </ul>
        </Card>

        {canAct && (
          <Card className={pane("attack")}>
            <h2 className="mb-2 text-lg font-semibold">{hasSpells ? "Attack and cast" : "Attack"}</h2>
            <AttackRoller
              attacks={attacks}
              caster={myPc}
              self={me && { id: me.id, name: me.name, ac: null, detail: "", isDown: false }}
              targets={targets}
              saveLabel={localEncounter ? "Save roll" : "Send to DM"}
              onAttack={(result) => {
                const cast = me && spellCastEvent(result, me.id, myPc?.id);
                if (cast && localEncounter) {
                  dispatchEncounterEvent(localEncounter.id, cast);
                } else if (cast && myPc && cast.slotLevel > 0) {
                  const { spellcasting } = myPc;
                  updatePc(myPc.id, {
                    spellcasting: { ...spellcasting, spellSlots: changeSlotUse(spellcasting.spellSlots, cast.slotLevel, 1) },
                  });
                }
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
                  Your DM did not get it.
                  <Button variant="outline" className="min-h-11" onClick={sendAttack.retry}>Send again</Button>
                </span>
              )}
            </div>
          </Card>
        )}

        {myPc && (
          <Card className={pane("roll")}>
            <h2 className="mb-2 text-lg font-semibold">Roll d20</h2>
            <QuickRoll onRecord={recordRoll} />
          </Card>
        )}
      </div>
    </PlayerShell>
  );
}

/** One line in the initiative. HP numbers for characters, a rough state for everyone else. */
function InitiativeRow({
  participant: p, isMine, isActive, cueActive,
}: {
  participant: ParticipantView;
  isMine: boolean;
  isActive: boolean;
  cueActive: boolean;
}) {
  const rowRef = useRef<HTMLLIElement>(null);
  useEffect(() => {
    if (isActive) rowRef.current?.scrollIntoView({ block: "nearest" });
  }, [isActive]);
  const tier = p.hpTier ?? hpTier(p.currentHp, p.maxHp);

  return (
    <li
      ref={rowRef}
      aria-current={isActive ? "true" : undefined}
      className={cn(
        "flex min-h-12 scroll-my-24 items-center gap-2.5 rounded-lg px-2 py-0.5",
        cueClass(cueActive),
        isActive && "bg-combat-active-row-bg",
        isMine && "shadow-[inset_0_0_0_2px_var(--accent)]"
      )}
    >
      <span className="w-6 shrink-0 text-right font-mono text-base font-bold">
        <span className="sr-only">Initiative </span>
        {p.initiative ?? "–"}
      </span>
      <ParticipantAvatar name={p.name} visual={p.visual} size="sm" />
      <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-1.5 gap-y-0.5">
        <span className="max-w-full truncate text-base font-bold leading-tight">{p.name}</span>
        {isActive && (
          <span className="rounded-md bg-accent px-1.5 text-sm font-bold leading-snug text-[color:var(--on-accent)]">Turn</span>
        )}
        {isMine && (
          <span className="rounded-md bg-accent-soft px-1.5 text-sm font-bold leading-snug text-accent ring-1 ring-inset ring-accent/30">You</span>
        )}
        {p.conditions.map((c) => <ConditionChip key={c} label={c} />)}
      </span>
      {p.kind === "pc" ? (
        <span className="w-20 shrink-0 md:w-24"><HitPoints current={p.currentHp} max={p.maxHp} temp={p.tempHp} /></span>
      ) : (
        <span className={cn("shrink-0 rounded-md px-1.5 text-sm font-bold leading-snug", TIER_CLASS[tier])}>{tier}</span>
      )}
    </li>
  );
}
