"use client";

import { useCallback, useEffect, useState } from "react";
import { createSupabaseClient } from "../supabase/client";

export type CampaignPlayer = { user_id: string; display_name: string };

type Loaded = {
  campaignId: string;
  players: CampaignPlayer[];
  /** Character id to the user who has it. The DM has those nobody plays. */
  holders: Record<string, string>;
};

const LOAD_ERROR = "Could not load the players. Check your connection.";

/** The players in a campaign you lead, and which character each of them has. */
export function useCampaignPlayers(campaignId: string | null) {
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!campaignId) return;
    const supabase = createSupabaseClient();
    const [players, assignments] = await Promise.all([
      supabase.rpc("list_campaign_players", { p_campaign_id: campaignId }),
      supabase.from("pc_assignments").select("pc_id, user_id").eq("campaign_id", campaignId),
    ]);
    if (players.error || assignments.error) {
      setError(LOAD_ERROR);
      return;
    }
    setError(null);
    setLoaded({
      campaignId,
      players: (players.data ?? []) as CampaignPlayer[],
      holders: Object.fromEntries((assignments.data ?? []).map((a) => [a.pc_id, a.user_id])),
    });
  }, [campaignId]);

  // Players join from their own devices, so look again when the DM comes back.
  useEffect(() => {
    const refresh = () => void load().catch(() => setError(LOAD_ERROR));
    refresh();
    window.addEventListener("focus", refresh);
    return () => window.removeEventListener("focus", refresh);
  }, [load]);

  /** Gives a character to a player, or takes it back when userId is null. */
  const assign = useCallback(
    async (pcId: string, userId: string | null) => {
      const supabase = createSupabaseClient();
      const { data } = await supabase.auth.getSession();
      const holder = userId ?? data.session?.user.id;
      if (!holder) throw new Error("Sign in again to change players.");
      const { error: failure } = await supabase
        .from("pc_assignments")
        .upsert({ pc_id: pcId, campaign_id: campaignId, user_id: holder }, { onConflict: "pc_id" });
      if (failure) {
        throw new Error(
          failure.code === "23503"
            ? "This character isn't saved yet. Wait a moment and try again."
            : "Could not change the player. Try again."
        );
      }
      setLoaded((prev) => prev && { ...prev, holders: { ...prev.holders, [pcId]: holder } });
    },
    [campaignId]
  );

  // Never show one campaign's players in another while the next one loads.
  const current = loaded?.campaignId === campaignId ? loaded : null;
  const playerOf = (pcId: string) =>
    current?.players.find((p) => p.user_id === current.holders[pcId]) ?? null;

  return { players: current?.players ?? null, playerOf, assign, error };
}
