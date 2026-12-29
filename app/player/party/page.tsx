"use client";

/**
 * /player/party — Read-only party overview.
 * One line for each character, so a player can check on the others between fights.
 */

import { useMemo } from "react";
import { useAppStore } from "../../lib/store/appStore";
import { usePlayerSession } from "../../lib/store/usePlayerSession";
import { useCampaignPlayerView } from "../../lib/player/useCampaignPlayerView";
import { cueClass } from "../../lib/player/playerCue";
import { PlayerShell } from "../../components/PlayerShell";
import { CharacterRow, RowStat } from "../../components/PartyRow";
import { Card, cn } from "../../components/ui";

export default function PlayerPartyPage() {
  const { state } = useAppStore();
  const { selectedPcId, campaignId } = usePlayerSession();
  const { payload: snapshot, status, cues } = useCampaignPlayerView(campaignId);
  const pcsById = useMemo(() => new Map(state.pcs.map((pc) => [pc.id, pc])), [state.pcs]);

  const partyList = useMemo(() => {
    if (!snapshot?.party) return state.pcs;
    return snapshot.party.map((pc) => {
      const local = pcsById.get(pc.pc_id);
      return {
        id: pc.pc_id,
        name: pc.name,
        className: pc.class_name,
        level: pc.level,
        currentHp: pc.current_hp,
        maxHp: pc.max_hp,
        tempHp: pc.temp_hp,
        conditions: pc.conditions ?? [],
        visual: pc.visual ?? local?.visual,
        playerName: pc.player_name ?? local?.playerName,
        race: pc.race ?? local?.race,
        ac: pc.ac ?? local?.ac ?? 0,
        inspiration: pc.inspiration ?? local?.inspiration ?? false,
      };
    });
  }, [snapshot, pcsById, state.pcs]);

  return (
    <PlayerShell realtimeStatus={snapshot || status === "loading" ? status : null}>
      <h1 className="mb-4 text-2xl font-semibold">The party</h1>
      <Card>
        {partyList.length === 0 ? (
          <p className="py-6 text-center text-muted">No characters yet. Ask your DM to add the party.</p>
        ) : (
          <ul className="-m-2 grid gap-x-6 gap-y-1 xl:grid-cols-2">
            {partyList.map((pc) => (
              <li key={pc.id} className={cn("rounded-lg", cueClass(cues.partyPcIds.includes(pc.id)))}>
                <CharacterRow
                  character={pc}
                  about={[pc.race, `${pc.className} ${pc.level || ""}`.trim(), pc.playerName].filter(Boolean).join(" · ")}
                  tag={
                    pc.id === selectedPcId && (
                      <span className="rounded-md bg-accent-soft px-1.5 text-sm font-bold leading-snug text-accent">You</span>
                    )
                  }
                >
                  {pc.ac > 0 && <RowStat label="AC" name="Armor class" value={pc.ac} />}
                </CharacterRow>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </PlayerShell>
  );
}
