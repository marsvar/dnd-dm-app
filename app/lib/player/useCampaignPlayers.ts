"use client";

import { useCallback, useEffect, useState } from "react";
import { activeAdminRole, getUsersToAdd, nameOfUser, type ManagedUser } from "../auth/access";
import { useAccess } from "../auth/AccessProvider";
import { createSupabaseClient } from "../supabase/client";

export type CampaignPlayer = { user_id: string; display_name: string };

type Loaded = {
  campaignId: string;
  players: CampaignPlayer[];
  /** Approved accounts outside the campaign. Only admins may see these. */
  others: CampaignPlayer[];
  /** Character id to the user who has it. The DM has those nobody plays. */
  holders: Record<string, string>;
};

const LOAD_ERROR = "Could not load the players. Check your connection.";

/**
 * The players in a campaign you lead, and which character each of them has. An admin can
 * also give a character to any other approved account, which then joins the campaign.
 */
export function useCampaignPlayers(campaignId: string | null) {
  const { userId: viewerId, access } = useAccess();
  const isAdmin = activeAdminRole(access) !== null;
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!campaignId) return;
    const supabase = createSupabaseClient();
    const [players, assignments, users] = await Promise.all([
      supabase.rpc("list_campaign_players", { p_campaign_id: campaignId }),
      supabase.from("pc_assignments").select("pc_id, user_id").eq("campaign_id", campaignId),
      isAdmin ? supabase.rpc("list_users") : null,
    ]);
    if (players.error || assignments.error) {
      setError(LOAD_ERROR);
      return;
    }
    // Without the full list, the campaign's own players can still be chosen.
    setError(users?.error ? "Could not load the other users. Check your connection." : null);
    const inCampaign = (players.data ?? []) as CampaignPlayer[];
    setLoaded({
      campaignId,
      players: inCampaign,
      others: getUsersToAdd(
        (users?.data ?? []) as ManagedUser[],
        viewerId,
        inCampaign.map((p) => p.user_id)
      ).map((u) => ({ user_id: u.user_id, display_name: nameOfUser(u) })),
      holders: Object.fromEntries((assignments.data ?? []).map((a) => [a.pc_id, a.user_id])),
    });
  }, [campaignId, isAdmin, viewerId]);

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
      const joins = loaded?.others.some((p) => p.user_id === userId) ?? false;
      if (joins) {
        // A player only sees campaigns they are a member of.
        const { error: joinFailure } = await supabase
          .from("campaign_members")
          .upsert(
            { campaign_id: campaignId, user_id: holder, role: "player" },
            { onConflict: "campaign_id,user_id", ignoreDuplicates: true }
          );
        if (joinFailure) throw new Error("Could not add the player to the campaign. Try again.");
      }
      const { error: failure } = await supabase
        .from("pc_assignments")
        .upsert({ pc_id: pcId, campaign_id: campaignId, user_id: holder }, { onConflict: "pc_id" });
      // Also after a failure: the player is in the campaign by now.
      if (joins) await load();
      if (failure) {
        throw new Error(
          failure.code === "23503"
            ? "This character isn't saved yet. Wait a moment and try again."
            : "Could not change the player. Try again."
        );
      }
      setLoaded((prev) => prev && { ...prev, holders: { ...prev.holders, [pcId]: holder } });
    },
    [campaignId, load, loaded]
  );

  // Never show one campaign's players in another while the next one loads.
  const current = loaded?.campaignId === campaignId ? loaded : null;
  const playerOf = (pcId: string) =>
    current?.players.find((p) => p.user_id === current.holders[pcId]) ?? null;

  return { players: current?.players ?? null, others: current?.others ?? [], playerOf, assign, error };
}
