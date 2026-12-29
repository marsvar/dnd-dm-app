"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { TooltipProvider } from "../../components/ui";
import type { SupabaseClient } from "@supabase/supabase-js";
import type {
  AppState,
  Campaign,
  Encounter,
  EncounterBaseline,
  EncounterParticipant,
  LogEntry,
  Monster,
  Note,
  ParticipantVisual,
  Pc,
} from "../models/types";
import { seedState } from "../data/srd";
import {
  DEFAULT_CURRENCY,
  DEFAULT_DEATH_SAVES,
  DEFAULT_FEATURES,
  DEFAULT_SKILL_PROFICIENCIES,
  DEFAULT_SPELLCASTING,
  DEFAULT_WEAPONS,
} from "../engine/pcEngine";
import type { EncounterEvent, EncounterEventInput } from "../engine/encounterEvents";
import { applyEncounterEvent } from "../engine/applyEncounterEvent";
import { canStartCombat, deleteCampaignFromState } from "../engine/campaignReducers";
import { buildPlayerViewSnapshot } from "../engine/playerViewProjection";
import { assignCloudIds, getEncounterBaseline, type Ledger } from "./cloudRows";
import { createCloudSync, type CloudStatus, type CloudSync } from "./cloudSync";

async function upsertPlayerView(
  supabase: SupabaseClient,
  campaignId: string,
  payload: unknown
): Promise<void> {
  await supabase.from("campaign_player_view").upsert({
    campaign_id: campaignId,
    payload,
    updated_at: new Date().toISOString(),
  }, { onConflict: "campaign_id" });
}

// ── localStorage keys ───────────────────────────────────────────────────────

// localStorage key that stores the DM's user ID when a player has connected
// via a /player?u=<dmUserId> link. Persists across page reloads so the player
// doesn't need to re-enter the link every session.
const PLAYER_CONNECT_KEY = "dnd_player_connect_id";

/**
 * v8 fields are optional in addPc so callers that don't supply them get
 * sensible defaults.  All other Pc fields (minus id) are still required.
 */
type AddPcInput = Omit<
  Pc,
  | "id"
  | "deathSaves"
  | "currency"
  | "features"
  | "spellcasting"
  | "weapons"
  | "personalityTraits"
  | "ideals"
  | "bonds"
  | "flaws"
> &
  Partial<
    Pick<
      Pc,
      | "deathSaves"
      | "currency"
      | "features"
      | "spellcasting"
      | "weapons"
      | "personalityTraits"
      | "ideals"
      | "bonds"
      | "flaws"
    >
  >;

type AppStore = {
  state: AppState;
  hydrated: boolean;
  syncing: boolean;
  /** Whether local changes have reached the cloud. */
  cloudStatus: CloudStatus;
  retryCloudSync: () => void;
  /** Refresh from the cloud after a player opens the DM's link. */
  connectToGame: (dmUserId: string) => Promise<void>;
  addMonster: (monster: Omit<Monster, "id" | "source"> & { source?: Monster["source"] }) => void;
  updateMonster: (id: string, updates: Partial<Monster>) => void;
  removeMonster: (id: string) => void;
  addPc: (pc: AddPcInput) => void;
  updatePc: (id: string, updates: Partial<Pc>) => void;
  removePc: (id: string) => void;
  addEncounter: (name: string, location?: string, campaignId?: string) => string;
  updateEncounter: (id: string, updates: Partial<Pick<Encounter, "name" | "location">>) => void;
  removeEncounter: (id: string) => void;
  addEncounterParticipant: (encounterId: string, participant: Omit<EncounterParticipant, "id">) => void;
  updateEncounterParticipant: (
    encounterId: string,
    participantId: string,
    updates: Partial<EncounterParticipant>
  ) => void;
  removeEncounterParticipant: (encounterId: string, participantId: string) => void;
  setEncounterRound: (encounterId: string, round: number) => void;
  startEncounter: (encounterId: string) => void;
  stopEncounter: (encounterId: string) => void;
  advanceEncounterTurn: (encounterId: string, direction: 1 | -1) => void;
  dispatchEncounterEvent: (
    encounterId: string,
    event: EncounterEventInput
  ) => void;
  undoEncounterEvent: (encounterId: string) => void;
  addNote: (note: Omit<Note, "id" | "createdAt">) => void;
  updateNote: (id: string, updates: Partial<Note>) => void;
  removeNote: (id: string) => void;
  addLogEntry: (entry: Omit<LogEntry, "id" | "timestamp">) => void;
  // --- Campaign actions ---
  addCampaign: (name: string, description?: string) => string;
  updateCampaign: (id: string, updates: Partial<Pick<Campaign, "name" | "description">>) => void;
  deleteCampaign: (id: string) => void;
  setActiveCampaign: (id: string | null) => void;
  addCampaignMember: (campaignId: string, pcId: string) => void;
  removeCampaignMember: (campaignId: string, pcId: string) => void;
  resetState: () => void;
};

const STORAGE_KEY = "dnd_dm_app_v1";
const LEDGER_KEY = "dnd_dm_app_cloud_v1";

const AppStoreContext = createContext<AppStore | null>(null);

const createId = () => {
  if (typeof crypto !== "undefined" && crypto.randomUUID) {
    return crypto.randomUUID();
  }
  // randomUUID needs a secure context. The cloud only accepts UUIDs, so build one.
  return "10000000-1000-4000-8000-100000000000".replace(/[018]/g, (c) =>
    (Number(c) ^ (crypto.getRandomValues(new Uint8Array(1))[0] & (15 >> (Number(c) / 4)))).toString(16)
  );
};

const normalizeVisual = (visual?: ParticipantVisual): ParticipantVisual => ({
  fallback: "initials",
  ...(visual ?? {}),
});

const normalizeParticipant = (
  participant: EncounterParticipant
): EncounterParticipant => ({
  ...participant,
  visual: normalizeVisual(participant.visual),
  deathSaves: participant.deathSaves ?? null,
});

const rebuildEncounterFromEvents = (
  baseline: EncounterBaseline,
  eventLog: EncounterEvent[]
): Encounter => {
  const projected = eventLog.reduce(applyEncounterEvent, {
    ...baseline,
    eventLog: [],
  });
  return {
    ...projected,
    eventLog,
    eventLogBase: baseline,
  };
};

/** Fills in fields that older saves and cloud rows may lack. */
const normalizeState = (parsed: AppState): AppState => {
  const parsedMonsters = Array.isArray(parsed.monsters) ? parsed.monsters : [];
  const parsedPcs = Array.isArray(parsed.pcs) ? parsed.pcs : seedState.pcs;
  const missingSeedMonsters = seedState.monsters.filter(
    (monster) => !parsedMonsters.some((existing) => existing.id === monster.id)
  );
  // Build a lookup so SRD seed images can be applied to existing saved monsters
  // that don't yet have a user-set imageUrl.
  const seedById = Object.fromEntries(seedState.monsters.map((m) => [m.id, m]));
  const normalizedEncounters = (parsed.encounters ?? []).map((encounter) => ({
    ...encounter,
    eventLog: Array.isArray(encounter.eventLog) ? encounter.eventLog : [],
    participants: Array.isArray(encounter.participants)
      ? encounter.participants.map(normalizeParticipant)
      : [],
  }));
  return {
    ...seedState,
    ...parsed,
    campaigns: Array.isArray(parsed.campaigns) ? parsed.campaigns : [],
    campaignMembers: Array.isArray(parsed.campaignMembers) ? parsed.campaignMembers : [],
    activeCampaignId: parsed.activeCampaignId ?? null,
    monsters: [...parsedMonsters, ...missingSeedMonsters].map((monster) => {
      const seed = seedById[monster.id];
      // Apply seed imageUrl as a default only when the user hasn't set their own.
      const visual = normalizeVisual(monster.visual);
      if (!visual.imageUrl && seed?.visual?.imageUrl) {
        visual.imageUrl = seed.visual.imageUrl;
      }
      return { ...monster, visual };
    }),
    pcs: parsedPcs.map((pc) => ({
      ...pc,
      visual: normalizeVisual(pc.visual),
      // v7: backfill skillProficiencies
      skillProficiencies: pc.skillProficiencies ?? { ...DEFAULT_SKILL_PROFICIENCIES },
      // v8: backfill new required fields
      deathSaves: pc.deathSaves ?? { ...DEFAULT_DEATH_SAVES },
      currency: pc.currency ?? { ...DEFAULT_CURRENCY },
      features: pc.features ?? [...DEFAULT_FEATURES],
      spellcasting: pc.spellcasting ?? { ...DEFAULT_SPELLCASTING },
      weapons: pc.weapons ?? [...DEFAULT_WEAPONS],
      personalityTraits: pc.personalityTraits ?? "",
      ideals: pc.ideals ?? "",
      bonds: pc.bonds ?? "",
      flaws: pc.flaws ?? "",
    })),
    encounters: normalizedEncounters,
  };
};

/** The saved local state, or null when there is none we can use. */
const readLocalState = (): AppState | null => {
  if (typeof window === "undefined") return null;
  const raw = window.localStorage.getItem(STORAGE_KEY);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as AppState;
    return parsed.version === seedState.version ? normalizeState(parsed) : null;
  } catch {
    return null;
  }
};

const loadState = (): AppState => readLocalState() ?? seedState;

/** First load. A ledger without usable state must go, or all cloud rows look deleted. */
const initState = (): AppState => {
  const local = readLocalState();
  if (!local && typeof window !== "undefined") window.localStorage.removeItem(LEDGER_KEY);
  return local ?? seedState;
};

const readLedger = (): Ledger | null => {
  try {
    const ledger = JSON.parse(window.localStorage.getItem(LEDGER_KEY) ?? "null") as Ledger | null;
    // Without the state it describes, a ledger would make everything look deleted.
    if (ledger?.stateVersion !== seedState.version || !readLocalState()) return null;
    return ledger;
  } catch {
    return null;
  }
};

const writeLedger = (ledger: Ledger) =>
  window.localStorage.setItem(LEDGER_KEY, JSON.stringify(ledger));

const userBackupKey = (userId: string) => `${STORAGE_KEY}:${userId}`;

/** Two people may share a browser. Keep unsynced work of the one who left. */
const switchUser = (from: Ledger, toUserId: string) => {
  window.localStorage.setItem(
    userBackupKey(from.userId),
    JSON.stringify({ state: loadState(), ledger: from })
  );
  const raw = window.localStorage.getItem(userBackupKey(toUserId));
  if (!raw) return null;
  const saved = JSON.parse(raw) as { state: AppState; ledger: Ledger };
  window.localStorage.removeItem(userBackupKey(toUserId));
  if (saved.state.version !== seedState.version) return null;
  return { state: normalizeState(saved.state), ledger: saved.ledger };
};

export const AppStoreProvider = ({ children }: { children: React.ReactNode }) => {
  const [state, setState] = useState<AppState>(initState);
  const [cloudStatus, setCloudStatus] = useState<CloudStatus>({ kind: "off" });
  const syncing = cloudStatus.kind === "loading";
  const stateRef = useRef(state);
  const cloudRef = useRef<CloudSync | null>(null);
  const hydrated = true;
  const syncTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const playerViewTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const playerViewOwnedIdsRef = useRef<Set<string> | null>(null);
  const playerViewOwnedIdsFetchedAtRef = useRef<number | null>(null);
  const playerViewOwnedUserIdRef = useRef<string | null>(null);
  const playerViewCampaignSignatureRef = useRef<string>("");
  const playerViewActiveCampaignRef = useRef<string | null>(null);
  const playerViewPublishedIdsRef = useRef<Set<string>>(new Set());
  const PLAYER_VIEW_OWNED_IDS_TTL = 60000;

  // Keep the latest state in localStorage (instant) and the cloud (debounced).
  // Runs before the effect below so the sync never sees an older state.
  useEffect(() => {
    stateRef.current = state;
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    if (syncTimerRef.current) clearTimeout(syncTimerRef.current);
    syncTimerRef.current = setTimeout(() => void cloudRef.current?.save(), 500);
  }, [state]);

  // Load from the cloud whenever a user is signed in: INITIAL_SESSION fires on page
  // load, SIGNED_IN on login and when the tab regains focus.
  useEffect(() => {
    let cancelled = false;
    let cleanup: (() => void) | undefined;

    void (async () => {
      const { createSupabaseClient } = await import("../supabase/client");
      if (cancelled) return;
      const supabase = createSupabaseClient();
      const cloud = createCloudSync({
        supabase,
        seed: seedState,
        normalize: normalizeState,
        newId: createId,
        getState: () => stateRef.current,
        // The ledger is written right after this, so the state it describes must
        // already be rendered and in localStorage.
        applyState: (update) => {
          let from: AppState | null = null;
          let to: AppState | null = null;
          flushSync(() =>
            setState((prev) => {
              // StrictMode calls updaters twice; new ids must not differ.
              if (!to || from !== prev) {
                from = prev;
                to = update(prev);
              }
              return to;
            })
          );
          if (!to) return;
          stateRef.current = to;
          window.localStorage.setItem(STORAGE_KEY, JSON.stringify(to));
        },
        withLock: async (task) => {
          await (navigator.locks ? navigator.locks.request("dnd-cloud-sync", task) : task());
        },
        readLedger,
        writeLedger,
        switchUser,
        onStatus: setCloudStatus,
      });
      cloudRef.current = cloud;
      const {
        data: { subscription },
      } = supabase.auth.onAuthStateChange((event, session) => {
        if ((event === "INITIAL_SESSION" || event === "SIGNED_IN") && session?.user) {
          void cloud.signIn(session.user.id);
        } else if (event === "SIGNED_OUT") {
          cloud.signOut();
        }
      });
      const handleOnline = () => void cloud.retry();
      window.addEventListener("online", handleOnline);
      cleanup = () => {
        window.removeEventListener("online", handleOnline);
        subscription.unsubscribe();
        cloud.dispose();
        cloudRef.current = null;
      };
    })();

    return () => {
      cancelled = true;
      cleanup?.();
    };
  }, []);

  const retryCloudSync = useCallback(() => void cloudRef.current?.retry(), []);

  useEffect(() => {
    if (syncing) return;
    const collectCampaignIds = () => {
      const ids = new Set<string>();
      if (state.activeCampaignId) ids.add(state.activeCampaignId);
      for (const encounter of state.encounters) {
        if (encounter.isRunning && encounter.campaignId) {
          ids.add(encounter.campaignId);
        }
      }
      return Array.from(ids);
    };

    if (playerViewTimerRef.current) clearTimeout(playerViewTimerRef.current);
    playerViewTimerRef.current = setTimeout(() => {
      void (async () => {
        try {
          const { createSupabaseClient } = await import("../supabase/client");
          const supabase = createSupabaseClient();
          const {
            data: { user },
          } = await supabase.auth.getUser();
          if (!user) return;

          const now = Date.now();
          if (playerViewOwnedUserIdRef.current !== user.id) {
            playerViewOwnedUserIdRef.current = user.id;
            playerViewOwnedIdsRef.current = null;
            playerViewOwnedIdsFetchedAtRef.current = null;
          }
          // Ownership does not change within the app; IDs are sufficient here.
          // TTL refresh covers any rare external ownership changes.
          const campaignSignature = state.campaigns.map((c) => c.id).sort().join("|");
          if (playerViewCampaignSignatureRef.current !== campaignSignature) {
            playerViewCampaignSignatureRef.current = campaignSignature;
            playerViewOwnedIdsRef.current = null;
            playerViewOwnedIdsFetchedAtRef.current = null;
          }
          let ownedIds = playerViewOwnedIdsRef.current ?? new Set<string>();
          const ownedFresh =
            ownedIds &&
            playerViewOwnedIdsFetchedAtRef.current !== null &&
            now - playerViewOwnedIdsFetchedAtRef.current < PLAYER_VIEW_OWNED_IDS_TTL;
          const activeCampaignId = state.activeCampaignId;
          const activeChanged = playerViewActiveCampaignRef.current !== activeCampaignId;
          if (activeChanged) {
            playerViewActiveCampaignRef.current = activeCampaignId;
          }
          const needsRefreshForActive =
            Boolean(activeCampaignId) &&
            activeChanged &&
            !ownedIds.has(activeCampaignId as string);

          if (!ownedFresh || needsRefreshForActive) {
            const { data: ownedCampaigns } = await supabase
              .from("campaigns")
              .select("id")
              .eq("dm_user_id", user.id);
            ownedIds = new Set(
              (ownedCampaigns ?? []).map((c: { id: string }) => c.id)
            );
            playerViewOwnedIdsRef.current = ownedIds;
            playerViewOwnedIdsFetchedAtRef.current = now;
          }
          if (!ownedIds.size) return;

          const campaignIds = collectCampaignIds().filter((id) => ownedIds.has(id));
          const publishIds = new Set([
            ...playerViewPublishedIdsRef.current,
            ...campaignIds,
          ]);
          if (!publishIds.size) return;

          await Promise.all(
            Array.from(publishIds).map((campaignId) =>
              upsertPlayerView(
                supabase,
                campaignId,
                buildPlayerViewSnapshot(state, campaignId)
              )
            )
          );
          playerViewPublishedIdsRef.current = new Set(campaignIds);
        } catch {
          // Non-fatal
        }
      })();
    }, 300);

    return () => {
      if (playerViewTimerRef.current) {
        clearTimeout(playerViewTimerRef.current);
        playerViewTimerRef.current = null;
      }
    };
  }, [state.activeCampaignId, state.campaignMembers, state.encounters, state.pcs, state.campaigns, syncing]);

  // React to changes made by the DM in another tab/window.
  // The `storage` event fires in every tab EXCEPT the one that wrote the change,
  // giving the player view live updates with zero extra dependencies.
  useEffect(() => {
    if (typeof window === "undefined") return;
    const handleStorage = (e: StorageEvent) => {
      if (e.key !== STORAGE_KEY || e.newValue === null) return;
      try {
        const next = loadState();
        setState(next);
      } catch {
        // Ignore malformed storage events
      }
    };
    window.addEventListener("storage", handleStorage);
    return () => window.removeEventListener("storage", handleStorage);
  }, []);

  const addMonster = useCallback(
    (monster: Omit<Monster, "id" | "source"> & { source?: Monster["source"] }) => {
      setState((prev) => ({
        ...prev,
        monsters: [
          ...prev.monsters,
          {
            ...monster,
            id: createId(),
            source: monster.source ?? "Custom",
            visual: normalizeVisual(monster.visual),
          },
        ],
      }));
    },
    []
  );

  const updateMonster = useCallback((id: string, updates: Partial<Monster>) => {
    setState((prev) => ({
      ...prev,
      monsters: prev.monsters.map((monster) =>
        monster.id === id ? { ...monster, ...updates } : monster
      ),
    }));
  }, []);

  const removeMonster = useCallback((id: string) => {
    setState((prev) => ({
      ...prev,
      monsters: prev.monsters.filter((monster) => monster.id !== id),
    }));
  }, []);

  const addPc = useCallback((pc: AddPcInput) => {
    setState((prev) => ({
      ...prev,
      pcs: [
        ...prev.pcs,
        {
          // Spread caller values first, then apply v8 defaults via ?? so
          // existing keys win and TypeScript doesn't raise TS2783.
          ...pc,
          id: createId(),
          visual: normalizeVisual(pc.visual),
          persistToCloud: pc.persistToCloud ?? true,
          deathSaves: pc.deathSaves ?? { ...DEFAULT_DEATH_SAVES },
          currency: pc.currency ?? { ...DEFAULT_CURRENCY },
          features: pc.features ?? [...DEFAULT_FEATURES],
          spellcasting: pc.spellcasting ?? { ...DEFAULT_SPELLCASTING },
          weapons: pc.weapons ?? [...DEFAULT_WEAPONS],
          personalityTraits: pc.personalityTraits ?? "",
          ideals: pc.ideals ?? "",
          bonds: pc.bonds ?? "",
          flaws: pc.flaws ?? "",
        },
      ],
    }));
  }, []);

  const updatePc = useCallback((id: string, updates: Partial<Pc>) => {
    setState((prev) => ({
      ...prev,
      pcs: prev.pcs.map((pc) => (pc.id === id ? { ...pc, ...updates } : pc)),
    }));
  }, []);

  const removePc = useCallback((id: string) => {
    setState((prev) => ({
      ...prev,
      pcs: prev.pcs.filter((pc) => pc.id !== id),
    }));
  }, []);

  const addEncounter = useCallback((name: string, location?: string, campaignId?: string) => {
    const id = createId();
    setState((prev) => ({
      ...prev,
      encounters: [
        ...prev.encounters,
        {
          id,
          name,
          location,
          campaignId,
          round: 1,
          isRunning: false,
          activeParticipantId: null,
          participants: [],
          eventLog: [],
        },
      ],
    }));
    return id;
  }, []);

  const removeEncounter = useCallback((id: string) => {
    setState((prev) => ({
      ...prev,
      encounters: prev.encounters.filter((encounter) => encounter.id !== id),
    }));
  }, []);

  const updateEncounter = useCallback(
    (id: string, updates: Partial<Pick<Encounter, "name" | "location">>) => {
      setState((prev) => ({
        ...prev,
        encounters: prev.encounters.map((encounter) =>
          encounter.id === id && !encounter.isRunning
            ? {
                ...encounter,
                name: updates.name ?? encounter.name,
                location: updates.location !== undefined ? updates.location : encounter.location,
              }
            : encounter
        ),
      }));
    },
    []
  );

  const addEncounterParticipant = useCallback(
    (encounterId: string, participant: Omit<EncounterParticipant, "id">) => {
      setState((prev) => ({
        ...prev,
        encounters: prev.encounters.map((encounter) =>
          encounter.id === encounterId
            ? {
                ...encounter,
                ...(encounter.isRunning
                  ? {}
                  : {
                participants: [
                  ...encounter.participants,
                  { ...participant, id: createId(), visual: normalizeVisual(participant.visual) },
                ],
                  }),
              }
            : encounter
        ),
      }));
    },
    []
  );

  const updateEncounterParticipant = useCallback(
    (encounterId: string, participantId: string, updates: Partial<EncounterParticipant>) => {
      setState((prev) => ({
        ...prev,
        encounters: prev.encounters.map((encounter) =>
          encounter.id === encounterId
            ? {
                ...encounter,
                ...(encounter.isRunning
                  ? {}
                  : {
                participants: encounter.participants.map((participant) =>
                  participant.id === participantId
                    ? (() => {
                        const nextMaxHp =
                          updates.maxHp !== undefined ? updates.maxHp : participant.maxHp;
                        let nextCurrentHp =
                          updates.currentHp !== undefined
                            ? updates.currentHp
                            : participant.currentHp;
                        if (nextCurrentHp !== null && nextCurrentHp !== undefined) {
                          const floor = 0;
                          if (nextMaxHp !== null && nextMaxHp !== undefined) {
                            nextCurrentHp = Math.min(nextMaxHp, Math.max(floor, nextCurrentHp));
                          } else {
                            nextCurrentHp = Math.max(floor, nextCurrentHp);
                          }
                        }
                        return {
                          ...participant,
                          ...updates,
                          maxHp: nextMaxHp ?? participant.maxHp,
                          currentHp:
                            updates.currentHp === undefined
                              ? participant.currentHp
                              : nextCurrentHp,
                        };
                      })()
                    : participant
                ),
                  }),
              }
            : encounter
        ),
      }));
    },
    []
  );

  const removeEncounterParticipant = useCallback(
    (encounterId: string, participantId: string) => {
      const fullEvent: EncounterEvent = {
        id: createId(),
        at: new Date().toISOString(),
        t: "PARTICIPANT_REMOVED",
        participantId,
      };
      setState((prev) => ({
        ...prev,
        encounters: prev.encounters.map((encounter) =>
          encounter.id === encounterId
            ? {
                ...encounter,
                ...(encounter.isRunning
                  ? (() => {
                      const baseline = getEncounterBaseline(encounter);
                      const eventLog = [...encounter.eventLog, fullEvent];
                      return rebuildEncounterFromEvents(baseline, eventLog);
                    })()
                  : {
                participants: encounter.participants.filter(
                  (participant) => participant.id !== participantId
                ),
                activeParticipantId:
                  encounter.activeParticipantId === participantId
                    ? null
                    : encounter.activeParticipantId,
                  }),
              }
            : encounter
        ),
      }));
    },
    []
  );

  const setEncounterRound = useCallback((encounterId: string, round: number) => {
    setState((prev) => ({
      ...prev,
      encounters: prev.encounters.map((encounter) =>
        encounter.id === encounterId
          ? encounter.isRunning
            ? encounter
            : { ...encounter, round }
          : encounter
      ),
    }));
  }, []);

  const dispatchEncounterEvent = useCallback(
    (encounterId: string, event: EncounterEventInput) => {
      // Enforce: only one encounter may be running per campaign at a time.
      if (event.t === "COMBAT_STARTED") {
        setState((prev) => {
          if (!canStartCombat(prev.encounters, encounterId)) {
            const target = prev.encounters.find((e) => e.id === encounterId);
            const conflict = prev.encounters.find(
              (e) =>
                e.id !== encounterId &&
                e.campaignId === target?.campaignId &&
                e.isRunning
            );
            console.warn(
              `[AppStore] Cannot start encounter "${target?.name}": ` +
                `encounter "${conflict?.name}" is already running in this campaign.`
            );
            return prev; // no-op
          }
          return prev; // proceed to the real setState below
        });
      }
      const normalizedEvent: EncounterEventInput =
        event.t === "PARTICIPANT_ADDED"
          ? {
              ...event,
              participant: {
                ...event.participant,
                visual: normalizeVisual(event.participant.visual),
              },
            }
          : event;
      const fullEvent: EncounterEvent = {
        ...normalizedEvent,
        id: createId(),
        at: new Date().toISOString(),
      };
      const AUTO_LOG_EVENTS = new Set([
        "COMBAT_STARTED",
        "COMBAT_STOPPED",
        "ENCOUNTER_COMPLETED",
      ]);
      setState((prev) => {
        const updatedEncounters = prev.encounters.map((encounter) => {
          if (encounter.id !== encounterId) return encounter;
          const eventLog = [...encounter.eventLog, fullEvent];
          const baseline = getEncounterBaseline(encounter);
          return rebuildEncounterFromEvents(baseline, eventLog);
        });

        // --- PC side-effects ---
        let updatedPcs = prev.pcs;

        // Death save writeback: atomically sync deathSaves to canonical Pc record.
        if (fullEvent.t === "DEATH_SAVES_SET") {
          const dsEvent = fullEvent as Extract<EncounterEvent, { t: "DEATH_SAVES_SET" }>;
          updatedPcs = prev.pcs.map((pc) =>
            pc.id === dsEvent.pcId ? { ...pc, deathSaves: dsEvent.value } : pc
          );
        }

        // HP writeback on encounter completion: sync currentHp / tempHp back to Pc.
        if (fullEvent.t === "ENCOUNTER_COMPLETED") {
          const completedEncounter = updatedEncounters.find((e) => e.id === encounterId);
          if (completedEncounter) {
            const hpMap = new Map(
              completedEncounter.participants
                .filter((p) => p.kind === "pc" && p.refId)
                .map((p) => [p.refId!, { currentHp: p.currentHp, tempHp: p.tempHp }])
            );
            if (hpMap.size > 0) {
              updatedPcs = prev.pcs.map((pc) => {
                const hp = hpMap.get(pc.id);
                if (!hp) return pc;
                return {
                  ...pc,
                  currentHp: hp.currentHp ?? pc.currentHp,
                  tempHp: hp.tempHp ?? 0,
                };
              });
            }
          }
        }

        if (!AUTO_LOG_EVENTS.has(fullEvent.t)) {
          return { ...prev, encounters: updatedEncounters, pcs: updatedPcs };
        }
        const sourceEncounter = prev.encounters.find((e) => e.id === encounterId);
        const encounterName = sourceEncounter?.name ?? "Unknown encounter";
        const completedNotes =
          fullEvent.t === "ENCOUNTER_COMPLETED" && (fullEvent as { notes?: string }).notes
            ? ` \u2014 ${(fullEvent as { notes?: string }).notes}`
            : "";
        const textMap: Record<string, string> = {
          COMBAT_STARTED: `Combat started: ${encounterName}`,
          COMBAT_STOPPED: `Combat stopped: ${encounterName}`,
          ENCOUNTER_COMPLETED: `Encounter completed: ${encounterName}${completedNotes}`,
        };
        const autoEntry: LogEntry = {
          id: createId(),
          timestamp: fullEvent.at,
          text: textMap[fullEvent.t] ?? `[${fullEvent.t}] ${encounterName}`,
          encounterId,
          campaignId: sourceEncounter?.campaignId,
          source: "auto",
        };
        return {
          ...prev,
          encounters: updatedEncounters,
          pcs: updatedPcs,
          log: [...prev.log, autoEntry],
        };
      });
    },
    []
  );

  const undoEncounterEvent = useCallback((encounterId: string) => {
    setState((prev) => ({
      ...prev,
      encounters: prev.encounters.map((encounter) => {
        if (encounter.id !== encounterId) {
          return encounter;
        }
        if (!encounter.eventLog.length) {
          return encounter;
        }
        const baseline = getEncounterBaseline(encounter);
        const eventLog = encounter.eventLog.slice(0, -1);
        if (!eventLog.length) {
          return {
            ...baseline,
            eventLog: [],
          };
        }
        return rebuildEncounterFromEvents(baseline, eventLog);
      }),
    }));
  }, []);

  const startEncounter = useCallback((encounterId: string) => {
    dispatchEncounterEvent(encounterId, { t: "COMBAT_STARTED" });
  }, [dispatchEncounterEvent]);

  const stopEncounter = useCallback((encounterId: string) => {
    dispatchEncounterEvent(encounterId, { t: "COMBAT_STOPPED" });
  }, [dispatchEncounterEvent]);

  const advanceEncounterTurn = useCallback((encounterId: string, direction: 1 | -1) => {
    dispatchEncounterEvent(encounterId, { t: "TURN_ADVANCED", direction });
  }, [dispatchEncounterEvent]);

  const addNote = useCallback((note: Omit<Note, "id" | "createdAt">) => {
    setState((prev) => ({
      ...prev,
      notes: [
        ...prev.notes,
        { ...note, id: createId(), createdAt: new Date().toISOString() },
      ],
    }));
  }, []);

  const updateNote = useCallback((id: string, updates: Partial<Note>) => {
    setState((prev) => ({
      ...prev,
      notes: prev.notes.map((note) => (note.id === id ? { ...note, ...updates } : note)),
    }));
  }, []);

  const removeNote = useCallback((id: string) => {
    setState((prev) => ({
      ...prev,
      notes: prev.notes.filter((note) => note.id !== id),
    }));
  }, []);

  const addLogEntry = useCallback((entry: Omit<LogEntry, "id" | "timestamp">) => {
    setState((prev) => ({
      ...prev,
      log: [
        { ...entry, id: createId(), timestamp: new Date().toISOString() },
        ...prev.log,
      ],
    }));
  }, []);

  const addCampaign = useCallback((name: string, description?: string) => {
    const id = createId();
    setState((prev) => ({
      ...prev,
      campaigns: [
        ...prev.campaigns,
        { id, name, description, createdAt: new Date().toISOString() },
      ],
      // Auto-select if this is the first campaign
      activeCampaignId: prev.activeCampaignId ?? id,
    }));
    return id;
  }, []);

  const updateCampaign = useCallback(
    (id: string, updates: Partial<Pick<Campaign, "name" | "description">>) => {
      setState((prev) => ({
        ...prev,
        campaigns: prev.campaigns.map((c) =>
          c.id === id ? { ...c, ...updates } : c
        ),
      }));
    },
    []
  );

  const deleteCampaign = useCallback((id: string) => {
    setState((prev) => deleteCampaignFromState(prev, id));
  }, []);

  const setActiveCampaign = useCallback((id: string | null) => {
    setState((prev) => ({ ...prev, activeCampaignId: id }));
  }, []);

  const addCampaignMember = useCallback((campaignId: string, pcId: string) => {
    setState((prev) => {
      // Idempotent: skip if already a member
      const exists = prev.campaignMembers.some(
        (m) => m.campaignId === campaignId && m.pcId === pcId
      );
      if (exists) return prev;
      return {
        ...prev,
        campaignMembers: [
          ...prev.campaignMembers,
          { id: createId(), campaignId, pcId },
        ],
      };
    });
  }, []);

  const removeCampaignMember = useCallback(
    (campaignId: string, pcId: string) => {
      setState((prev) => ({
        ...prev,
        campaignMembers: prev.campaignMembers.filter(
          (m) => !(m.campaignId === campaignId && m.pcId === pcId)
        ),
      }));
    },
    []
  );

  const resetState = useCallback(() => {
    setState(assignCloudIds(seedState, createId));
  }, []);

  /**
   * Called when a player opens /player?u=<dmUserId>. Access comes from campaign
   * membership, so this only refreshes what the signed-in player can already see.
   */
  const connectToGame = useCallback(async (dmUserId: string) => {
    window.localStorage.setItem(PLAYER_CONNECT_KEY, dmUserId);
    await cloudRef.current?.retry();
  }, []);

  const value = useMemo(
    () => ({
      state,
      hydrated,
      syncing,
      cloudStatus,
      retryCloudSync,
      connectToGame,
      addMonster,
      updateMonster,
      removeMonster,
      addPc,
      updatePc,
      removePc,
      addEncounter,
      updateEncounter,
      removeEncounter,
      addEncounterParticipant,
      updateEncounterParticipant,
      removeEncounterParticipant,
      setEncounterRound,
      startEncounter,
      stopEncounter,
      advanceEncounterTurn,
      dispatchEncounterEvent,
      undoEncounterEvent,
      addNote,
      updateNote,
      removeNote,
      addLogEntry,
      addCampaign,
      updateCampaign,
      deleteCampaign,
      setActiveCampaign,
      addCampaignMember,
      removeCampaignMember,
      resetState,
    }),
    [
      state,
      hydrated,
      syncing,
      cloudStatus,
      retryCloudSync,
      connectToGame,
      addMonster,
      updateMonster,
      removeMonster,
      addPc,
      updatePc,
      removePc,
      addEncounter,
      updateEncounter,
      removeEncounter,
      addEncounterParticipant,
      updateEncounterParticipant,
      removeEncounterParticipant,
      setEncounterRound,
      startEncounter,
      stopEncounter,
      advanceEncounterTurn,
      dispatchEncounterEvent,
      undoEncounterEvent,
      addNote,
      updateNote,
      removeNote,
      addLogEntry,
      addCampaign,
      updateCampaign,
      deleteCampaign,
      setActiveCampaign,
      addCampaignMember,
      removeCampaignMember,
      resetState,
    ]
  );

  return (
    <AppStoreContext.Provider value={value}>
      <TooltipProvider delayDuration={300}>{children}</TooltipProvider>
    </AppStoreContext.Provider>
  );
};

export const useAppStore = () => {
  const context = useContext(AppStoreContext);
  if (!context) {
    throw new Error("useAppStore must be used within AppStoreProvider");
  }
  return context;
};
