"use client";

/**
 * /player/character — the player's own sheet, saved as you type.
 *
 * Hit points, armor class and the other numbers you are asked for all the time stay at
 * the top. The rest is side by side on a wide screen and behind tabs below that.
 */

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Zap } from "lucide-react";
import { PanelTabs } from "../../components/PanelTabs";
import { ParticipantAvatar } from "../../components/ParticipantAvatar";
import { HitPoints, RowStat } from "../../components/PartyRow";
import { PlayerShell } from "../../components/PlayerShell";
import { Button, Card, ConditionChip, cn } from "../../components/ui";
import { getRunningEncounter } from "../../lib/engine/encounterSelectors";
import { formatMod, getInitiativeBonus, getPassivePerception } from "../../lib/engine/pcEngine";
import type { Pc } from "../../lib/models/types";
import { useCampaignPlayerView } from "../../lib/player/useCampaignPlayerView";
import { useAppStore } from "../../lib/store/appStore";
import { usePlayerSession } from "../../lib/store/usePlayerSession";
import { addSlots, SpellList, SpellSlots } from "../../components/SpellSheet";
import { BioPanel } from "./BioPanel";
import { Block } from "./Block";
import { FeaturesPanel } from "./FeaturesPanel";
import { CoinsPanel, WeaponsPanel } from "./GearPanel";
import { HitPointsPanel } from "./HitPointsPanel";
import { RollsPanel } from "./RollsPanel";
import { StatsPanel } from "./StatsPanel";

type Tab = "stats" | "combat" | "spells" | "features" | "bio" | "rolls";

const TABS: { id: Tab; label: string }[] = [
  { id: "stats", label: "Stats" },
  { id: "combat", label: "Combat" },
  { id: "spells", label: "Spells" },
  { id: "features", label: "Feats" },
  { id: "bio", label: "Bio" },
  { id: "rolls", label: "Rolls" },
];

export default function PlayerCharacterPage() {
  const { selectedPcId, campaignId } = usePlayerSession();
  const { state, syncing, updatePc } = useAppStore();
  const { payload: snapshot } = useCampaignPlayerView(campaignId);
  const router = useRouter();
  const pc = state.pcs.find((p) => p.id === selectedPcId);
  const [tab, setTab] = useState<Tab>("stats");
  // Only the DM's own device holds the encounter. Players see the snapshot of it.
  const localEncounter = useMemo(
    () => getRunningEncounter(state.encounters, campaignId),
    [state.encounters, campaignId]
  );
  const isInCombat = Boolean(localEncounter ?? snapshot?.active_encounter);

  if (!pc) {
    return (
      <PlayerShell>
        <Card className="space-y-4 py-10 text-center text-muted">
          {syncing ? (
            <p>Loading your character…</p>
          ) : (
            <>
              <p>This character is not available to you.</p>
              <Button onClick={() => router.push("/player")}>Choose character</Button>
            </>
          )}
        </Card>
      </PlayerShell>
    );
  }

  const up = (changes: Partial<Pc>) => updatePc(pc.id, changes);
  const pane = (id: Tab) => cn("space-y-3 [&>*]:animate-none", tab !== id && "max-lg:hidden");

  return (
    <PlayerShell>
      <Card className="mb-3 flex flex-wrap items-center gap-x-6 gap-y-2 p-3">
        <div className="flex min-w-0 flex-1 basis-60 items-center gap-3">
          <ParticipantAvatar name={pc.name} visual={pc.visual} size="lg" />
          <div className="min-w-0">
            <h1 className="truncate text-2xl font-semibold leading-tight">{pc.name}</h1>
            <p className="truncate text-muted">
              {[pc.race, `${pc.className} ${pc.level}`, pc.background].filter(Boolean).join(", ")}
            </p>
          </div>
        </div>
        {pc.conditions.length > 0 && (
          <div className="flex flex-wrap gap-1">
            {pc.conditions.map((c) => <ConditionChip key={c} label={c} />)}
          </div>
        )}
        <div className="flex items-center justify-between gap-3 max-sm:w-full sm:gap-5">
          <RowStat label="AC" name="Armor class" value={pc.ac} />
          <RowStat label="Init" name="Initiative" value={formatMod(getInitiativeBonus(pc))} />
          <RowStat label="Speed" name="Speed" value={pc.speed || "–"} className="w-auto whitespace-nowrap" />
          <RowStat label="PP" name="Passive perception" value={getPassivePerception(pc)} />
          <RowStat label="Prof" name="Proficiency bonus" value={formatMod(pc.proficiencyBonus)} />
        </div>
        <div className="flex items-center gap-4 max-sm:w-full">
          <span className="w-36 max-sm:flex-1">
            <HitPoints current={pc.currentHp} max={pc.maxHp} temp={pc.tempHp} />
          </span>
          <Button
            variant="outline"
            aria-pressed={pc.inspiration}
            onClick={() => up({ inspiration: !pc.inspiration })}
            className={cn("min-h-11 gap-1.5", pc.inspiration && "border-accent bg-accent-soft text-accent")}
          >
            <Zap size={15} aria-hidden />
            {pc.inspiration ? "Inspired" : "Inspiration"}
          </Button>
        </div>
      </Card>

      <PanelTabs tabs={TABS} open={tab} onOpen={setTab} className="mb-3 lg:hidden" />

      <div className="grid grid-cols-1 items-start gap-3 lg:grid-cols-2 xl:grid-cols-3">
        <div className="max-lg:contents lg:space-y-3">
          <div className={pane("stats")}><StatsPanel pc={pc} up={up} /></div>
          <div className={pane("spells")}>
            <Block title="Spellcasting" addLabel="Add slots" onAdd={addSlots({ pc, up })}><SpellSlots pc={pc} up={up} /></Block>
            <Block title="Spells"><SpellList pc={pc} up={up} /></Block>
          </div>
        </div>

        <div className="max-lg:contents lg:space-y-3">
          <div className={pane("combat")}>
            <HitPointsPanel pc={pc} up={up} isInCombat={isInCombat} />
            <WeaponsPanel pc={pc} up={up} />
            <CoinsPanel pc={pc} up={up} />
          </div>
        </div>

        <div className="max-lg:contents lg:grid lg:grid-cols-1 lg:items-start lg:gap-3 lg:max-xl:col-span-2 lg:max-xl:grid-cols-2">
          <div className="max-lg:contents lg:space-y-3">
            <div className={pane("rolls")}>
              <RollsPanel pcId={pc.id} pcName={pc.name} localEncounterId={localEncounter?.id ?? null} />
            </div>
            <div className={pane("features")}><FeaturesPanel pc={pc} up={up} /></div>
          </div>
          <div className={pane("bio")}><BioPanel pc={pc} up={up} /></div>
        </div>
      </div>
    </PlayerShell>
  );
}
