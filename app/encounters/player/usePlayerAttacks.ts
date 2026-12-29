"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { parseAttackResult, type AttackResult } from "../../lib/engine/attacks";
import { createSupabaseClient } from "../../lib/supabase/client";

export type PlayerAttack = { id: string; pcId: string; result: AttackResult };

type AttackRow = { id: string; pc_id: string; payload: unknown };

/** Attacks players have sent to this encounter and the DM has not handled yet, oldest first. */
export function usePlayerAttacks(campaignId: string | null, encounterId: string | null) {
  const supabase = useMemo(() => createSupabaseClient(), []);
  const [loaded, setLoaded] = useState<{ encounterId: string; attacks: PlayerAttack[] } | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!campaignId || !encounterId) return;
    let isCurrent = true;

    const load = async () => {
      const { data, error: loadError } = await supabase
        .from("player_attacks")
        .select("id, pc_id, payload")
        .eq("campaign_id", campaignId)
        .eq("encounter_id", encounterId)
        .order("created_at")
        .limit(50);
      if (!isCurrent) return;
      if (loadError) {
        setError("Could not load attacks from players.");
        return;
      }
      setError(null);
      setLoaded({
        encounterId,
        attacks: (data as AttackRow[]).flatMap((row) => {
          const result = parseAttackResult(row.payload);
          return result ? [{ id: row.id, pcId: row.pc_id, result }] : [];
        }),
      });
    };

    void load();
    const channel = supabase
      .channel(`player-attacks-${encounterId}`)
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "player_attacks", filter: `campaign_id=eq.${campaignId}` },
        () => void load()
      )
      .subscribe((event) => {
        // Catches up on anything sent while the connection was down.
        if (event === "SUBSCRIBED") void load();
      });
    window.addEventListener("focus", load);
    return () => {
      isCurrent = false;
      window.removeEventListener("focus", load);
      void supabase.removeChannel(channel);
    };
  }, [supabase, campaignId, encounterId]);

  /**
   * Takes an attack off the list. True only for the first one to do it, so the same
   * attack cannot be applied from two devices or by a double click.
   */
  const take = useCallback(
    async (id: string): Promise<boolean> => {
      const { data, error: takeError } = await supabase
        .from("player_attacks")
        .delete()
        .eq("id", id)
        .select("id");
      if (takeError) {
        setError("Could not reach the server, so the attack was not applied. Try again.");
        return false;
      }
      setError(null);
      setLoaded((prev) => prev && { ...prev, attacks: prev.attacks.filter((a) => a.id !== id) });
      return data.length > 0;
    },
    [supabase]
  );

  const attacks = loaded && loaded.encounterId === encounterId ? loaded.attacks : [];
  return { attacks, error, take };
}
