"use client";

import { useCallback } from "react";
import { useAppStore } from "../store/appStore";
import { rollLogText } from "./playerCharacters";

export type PlayerRoll = {
  mode: "digital" | "manual";
  context: string;
  formula: string;
  rawRolls: number[];
  total: number;
};

/**
 * Records a player's roll: as an encounter event when this browser holds the
 * encounter (the DM's own device), otherwise in the player's local log.
 */
export function useRecordRoll(
  pc: { id: string; name: string } | null,
  localEncounterId: string | null,
  campaignId: string | null
) {
  const { dispatchEncounterEvent, addLogEntry } = useAppStore();
  const pcId = pc?.id;
  const pcName = pc?.name;
  return useCallback(
    (roll: PlayerRoll) => {
      if (!pcId || !pcName) return;
      if (localEncounterId) {
        dispatchEncounterEvent(localEncounterId, { t: "ROLL_RECORDED", actorId: pcId, ...roll });
      } else {
        addLogEntry({
          text: rollLogText(pcName, roll.total, roll.context),
          source: "auto",
          campaignId: campaignId ?? undefined,
        });
      }
    },
    [pcId, pcName, localEncounterId, campaignId, dispatchEncounterEvent, addLogEntry]
  );
}
