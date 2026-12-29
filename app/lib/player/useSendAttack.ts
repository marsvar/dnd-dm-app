"use client";

import { useCallback, useMemo, useState } from "react";
import type { AttackResult } from "../engine/attacks";
import { createSupabaseClient } from "../supabase/client";

export type SendStatus = "idle" | "sending" | "sent" | "failed";

/** Sends a player's attack to the DM, who decides what happens to the target. */
export function useSendAttack(ids: {
  campaignId: string | null;
  pcId: string | null;
  encounterId: string | null;
}) {
  const { campaignId, pcId, encounterId } = ids;
  const supabase = useMemo(() => createSupabaseClient(), []);
  const [status, setStatus] = useState<SendStatus>("idle");
  const [last, setLast] = useState<AttackResult | null>(null);

  const send = useCallback(
    async (result: AttackResult) => {
      setLast(result);
      if (!campaignId || !pcId || !encounterId) {
        setStatus("failed");
        return;
      }
      setStatus("sending");
      const { error } = await supabase
        .from("player_attacks")
        .insert({ campaign_id: campaignId, pc_id: pcId, encounter_id: encounterId, payload: result });
      setStatus(error ? "failed" : "sent");
    },
    [supabase, campaignId, pcId, encounterId]
  );

  const retry = useCallback(() => {
    if (last) void send(last);
  }, [last, send]);

  return { status, send, retry };
}
