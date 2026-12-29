"use client";

/**
 * usePlayerSession — which campaign and character are open on the player pages.
 * Kept outside AppState and shared by every component that uses it.
 */

import { useSyncExternalStore } from "react";

const SESSION_KEY = "dnd_player_session_v2";

type PlayerSession = {
  selectedPcId: string | null;
  campaignId: string | null;
};

const EMPTY: PlayerSession = { selectedPcId: null, campaignId: null };
const listeners = new Set<() => void>();
let cachedRaw: string | null = null;
let cached: PlayerSession = EMPTY;

function getSnapshot(): PlayerSession {
  const raw = localStorage.getItem(SESSION_KEY);
  if (raw !== cachedRaw) {
    cachedRaw = raw;
    try {
      cached = { ...EMPTY, ...(JSON.parse(raw ?? "null") as PlayerSession | null) };
    } catch {
      cached = EMPTY;
    }
  }
  return cached;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

function write(session: PlayerSession) {
  localStorage.setItem(SESSION_KEY, JSON.stringify(session));
  listeners.forEach((listener) => listener());
}

const openPlayerCampaign = (campaignId: string) => write({ campaignId, selectedPcId: null });
const selectPc = (selectedPcId: string) => write({ ...getSnapshot(), selectedPcId });
const clearSession = () => write(EMPTY);

const noSubscribe = () => () => {};

export function usePlayerSession() {
  const session = useSyncExternalStore(subscribe, getSnapshot, () => EMPTY);
  // False on the server and in the first render, when the stored session is unknown.
  const hydrated = useSyncExternalStore(noSubscribe, () => true, () => false);
  return { ...session, hydrated, openPlayerCampaign, selectPc, clearSession };
}
