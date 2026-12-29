"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { useAppStore } from "../../lib/store/appStore";
import type { Encounter } from "../../lib/models/types";

const NUDGE_MS = 6000;

/** Deals damage from the list or an attack, and reminds the DM of concentration checks. */
export function useCombatDamage(encounter: Encounter | null) {
  const { dispatchEncounterEvent } = useAppStore();
  const [nudge, setNudge] = useState<{ id: string; dc: number } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);

  const dealDamage = useCallback((participantId: string, amount: number) => {
    if (!encounter) return null;
    const eventId = dispatchEncounterEvent(encounter.id, { t: "DAMAGE_APPLIED", participantId, amount });
    if (encounter.participants.find((p) => p.id === participantId)?.concentrating) {
      if (timer.current) clearTimeout(timer.current);
      setNudge({ id: participantId, dc: Math.max(10, Math.floor(amount / 2)) });
      timer.current = setTimeout(() => setNudge(null), NUDGE_MS);
    }
    return eventId;
  }, [encounter, dispatchEncounterEvent]);

  return { dealDamage, nudge };
}
