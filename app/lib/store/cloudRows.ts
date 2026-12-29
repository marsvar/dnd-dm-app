/**
 * Pure half of the cloud sync: turns AppState into table rows, compares them with
 * what this browser last saw in the cloud, and merges a cloud load into local state.
 *
 * The "ledger" is that memory: for every synced row, a signature of its content.
 * It separates "new here" from "deleted elsewhere" and "edited here" from "stale
 * here", so a sync only deletes rows this browser has seen and only writes changes.
 */
import type { AppState, Campaign, Encounter, EncounterBaseline } from "../models/types";
import type { EncounterEvent } from "../engine/encounterEvents";
import { groupCampaigns } from "../engine/campaignSelectors.ts";

export const SYNC_TABLES = [
  "campaigns",
  "pcs",
  "pc_assignments",
  "encounters",
  "encounter_events",
  "notes",
  "log_entries",
  "user_monsters",
  /** The signed-in player's own PC in someone else's campaign (update only). */
  "player_pcs",
] as const;

export type SyncTable = (typeof SYNC_TABLES)[number];
export type Row = Record<string, unknown> & { id: string };
export type RowSet = Record<SyncTable, Map<string, { row: Row; sig: string }>>;

export type Ledger = {
  userId: string;
  stateVersion: number;
  rows: Record<SyncTable, Record<string, string>>;
  /** Campaigns this user can read but does not run. Never written or deleted. */
  foreignCampaignIds: string[];
  foreignPcIds: string[];
  playerPcIds: string[];
  /** Campaign each PC row is stored under, including PCs outside the party. */
  pcCampaigns: Record<string, string>;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (id: string) => UUID.test(id);

/** JSON with sorted keys and no empty values, so equal content compares equal. */
export function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  if (value && typeof value === "object") {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, v]) => v !== undefined && v !== null)
      .sort(([a], [b]) => (a < b ? -1 : 1));
    return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonical(v)}`).join(",")}}`;
  }
  return JSON.stringify(value) ?? "null";
}

/** 53-bit string hash (cyrb53). Detects changes; not for security. */
function hash(value: unknown): string {
  const text = canonical(value);
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const ch = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}

export function emptyLedger(userId: string, stateVersion: number): Ledger {
  return {
    userId,
    stateVersion,
    rows: Object.fromEntries(SYNC_TABLES.map((t) => [t, {}])) as Ledger["rows"],
    foreignCampaignIds: [],
    foreignPcIds: [],
    playerPcIds: [],
    pcCampaigns: {},
  };
}

export function getEncounterBaseline(encounter: Encounter): EncounterBaseline {
  if (encounter.eventLogBase) {
    // Baselines saved before campaignId was included need it patched back in.
    if (!encounter.eventLogBase.campaignId && encounter.campaignId) {
      return { ...encounter.eventLogBase, campaignId: encounter.campaignId };
    }
    return encounter.eventLogBase;
  }
  return {
    id: encounter.id,
    name: encounter.name,
    location: encounter.location,
    campaignId: encounter.campaignId,
    round: Math.max(1, encounter.round || 1),
    isRunning: false,
    activeParticipantId: null,
    participants: encounter.participants,
  };
}

const ownedCampaigns = (state: AppState, ledger: Ledger): Campaign[] => {
  const foreign = new Set(ledger.foreignCampaignIds);
  return state.campaigns.filter((c) => isUuid(c.id) && !foreign.has(c.id));
};

const defaultCampaignId = (state: AppState, ledger: Ledger): string | null => {
  const owned = ownedCampaigns(state, ledger);
  return (owned.find((c) => c.id === state.activeCampaignId) ?? owned[0])?.id ?? null;
};

/**
 * Encounters, notes and log entries need a campaign in the cloud. Give the ones
 * without one the active campaign, so they stay put when the DM switches.
 */
export function adoptCampaign(state: AppState, ledger: Ledger): AppState {
  const target = defaultCampaignId(state, ledger);
  if (!target) return state;
  const known = new Set(state.campaigns.map((c) => c.id));
  let changed = false;
  const adopt = <T extends { campaignId?: string }>(items: T[]): T[] =>
    items.map((item) => {
      if (item.campaignId && known.has(item.campaignId)) return item;
      changed = true;
      return { ...item, campaignId: target };
    });
  const encounters = adopt(state.encounters).map((e) =>
    e.eventLogBase && e.eventLogBase.campaignId !== e.campaignId
      ? { ...e, eventLogBase: { ...e.eventLogBase, campaignId: e.campaignId } }
      : e
  );
  const notes = adopt(state.notes);
  const log = adopt(state.log);
  return changed ? { ...state, encounters, notes, log } : state;
}

export type CloudRows = {
  rows: RowSet;
  /** Items that cannot be stored until there is a campaign to put them in. */
  unplaced: number;
  /** PCs in more than one campaign; the cloud stores one campaign per PC. */
  multiCampaignPcs: number;
};

export function buildCloudRows(state: AppState, ledger: Ledger): CloudRows {
  const rows = Object.fromEntries(SYNC_TABLES.map((t) => [t, new Map()])) as RowSet;
  const put = (table: SyncTable, row: Row, sig = hash(row)) => rows[table].set(row.id, { row, sig });
  const foreignCampaigns = new Set(ledger.foreignCampaignIds);
  const foreignPcs = new Set(ledger.foreignPcIds);
  const playerPcs = new Set(ledger.playerPcIds);
  const fallback = defaultCampaignId(state, ledger);
  let unplaced = 0;
  let multiCampaignPcs = 0;

  for (const c of ownedCampaigns(state, ledger)) {
    put("campaigns", {
      id: c.id,
      name: c.name,
      description: c.description ?? null,
      created_at: c.createdAt,
    });
  }
  const isOwned = (id: string | undefined): id is string => Boolean(id && rows.campaigns.has(id));

  for (const pc of state.pcs) {
    if (pc.persistToCloud === false || !isUuid(pc.id)) continue;
    const content = { name: pc.name, data: pc as unknown as Record<string, unknown> };
    if (foreignPcs.has(pc.id)) {
      if (playerPcs.has(pc.id)) put("player_pcs", { id: pc.id, ...content });
      continue;
    }
    const stored = ledger.pcCampaigns[pc.id];
    const memberOf = state.campaignMembers
      .filter((m) => m.pcId === pc.id && isOwned(m.campaignId))
      .map((m) => m.campaignId);
    if (new Set(memberOf).size > 1) multiCampaignPcs++;
    const membership = memberOf.includes(stored) ? stored : memberOf[0];
    const campaignId = membership ?? (isOwned(stored) ? stored : fallback);
    if (!campaignId) {
      unplaced++;
      continue;
    }
    put("pcs", { id: pc.id, campaign_id: campaignId, ...content });
    if (membership) {
      put("pc_assignments", { id: pc.id, campaign_id: membership }, membership);
    }
  }

  for (const encounter of state.encounters) {
    if (encounter.campaignId && foreignCampaigns.has(encounter.campaignId)) continue;
    if (!isOwned(encounter.campaignId) || !isUuid(encounter.id)) {
      unplaced++;
      continue;
    }
    put("encounters", {
      id: encounter.id,
      campaign_id: encounter.campaignId,
      name: encounter.name,
      location: encounter.location ?? null,
      status:
        encounter.status === "completed"
          ? "completed"
          : encounter.isRunning
            ? "active"
            : "planned",
      baseline: getEncounterBaseline(encounter),
    });
    encounter.eventLog.forEach((event, seq) =>
      put(
        "encounter_events",
        { id: event.id, encounter_id: encounter.id, event, seq, created_at: event.at },
        `${encounter.id}:${seq}`
      )
    );
  }

  for (const note of state.notes) {
    if (note.campaignId && foreignCampaigns.has(note.campaignId)) continue;
    if (!isUuid(note.id)) continue; // bundled sample
    if (!isOwned(note.campaignId)) {
      unplaced++;
      continue;
    }
    put("notes", {
      id: note.id,
      campaign_id: note.campaignId,
      title: note.title,
      body: note.body,
      tags: note.tags,
      created_at: note.createdAt,
    });
  }

  for (const entry of state.log) {
    if (entry.campaignId && foreignCampaigns.has(entry.campaignId)) continue;
    if (!isUuid(entry.id)) continue; // bundled sample
    if (!isOwned(entry.campaignId)) {
      unplaced++;
      continue;
    }
    put("log_entries", {
      id: entry.id,
      campaign_id: entry.campaignId,
      encounter_id:
        entry.encounterId && rows.encounters.has(entry.encounterId) ? entry.encounterId : null,
      text: entry.text,
      timestamp: entry.timestamp,
      source: entry.source ?? "manual",
    });
  }

  for (const monster of state.monsters) {
    if (monster.source !== "Custom" || !isUuid(monster.id)) continue;
    put("user_monsters", { id: monster.id, data: monster });
  }

  return { rows, unplaced, multiCampaignPcs };
}

export type TablePlan = { inserts: Row[]; updates: Row[]; deletes: string[] };
export type SyncPlan = Record<SyncTable, TablePlan>;

export function planSync(rows: RowSet, ledger: Ledger): SyncPlan {
  return Object.fromEntries(
    SYNC_TABLES.map((table) => {
      const seen = ledger.rows[table];
      const plan: TablePlan = { inserts: [], updates: [], deletes: [] };
      for (const [id, { row, sig }] of rows[table]) {
        if (!(id in seen)) plan.inserts.push(row);
        else if (seen[id] !== sig) plan.updates.push(row);
      }
      // A player never deletes their PC from the DM's campaign through sync.
      if (table !== "player_pcs") {
        plan.deletes = Object.keys(seen).filter((id) => !rows[table].has(id));
      }
      return [table, plan];
    })
  ) as SyncPlan;
}

export const isPlanEmpty = (plan: SyncPlan) =>
  SYNC_TABLES.every((t) => {
    const { inserts, updates, deletes } = plan[t];
    return !inserts.length && !updates.length && !deletes.length;
  });

/** Records every row of a freshly loaded cloud state as seen. */
export function ledgerFromRemote(remote: AppState, base: Ledger): Ledger {
  const { rows } = buildCloudRows(remote, base);
  const next: Ledger = { ...base, rows: { ...base.rows } };
  for (const table of SYNC_TABLES) {
    next.rows[table] = Object.fromEntries([...rows[table]].map(([id, { sig }]) => [id, sig]));
  }
  return next;
}

/** Gives everything with a non-UUID id a new one, including all references to it. */
export function assignCloudIds(state: AppState, newId: () => string): AppState {
  const ids = [
    ...state.campaigns,
    ...state.pcs,
    ...state.encounters,
    ...state.encounters.flatMap((e) => e.eventLog as EncounterEvent[]),
    ...state.notes,
    ...state.log,
    ...state.monsters.filter((m) => m.source === "Custom"),
  ]
    .map((item) => item.id)
    .filter((id) => !isUuid(id));
  if (!ids.length) return state;
  const map = new Map(ids.map((id) => [id, newId()]));
  const visit = (value: unknown): unknown => {
    if (typeof value === "string") return map.get(value) ?? value;
    if (Array.isArray(value)) return value.map(visit);
    if (value && typeof value === "object") {
      return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, visit(v)]));
    }
    return value;
  };
  return visit(state) as AppState;
}

/** True when a bundled sample still looks exactly as shipped. */
function isUntouched(item: { id: string }, samples: Array<{ id: string }>): boolean {
  const sample = samples.find((s) => s.id === item.id);
  if (!sample) return false;
  const strip = (value: object) => {
    const rest: Record<string, unknown> = { ...value };
    // Filled in by the loader, not by the user.
    delete rest.visual;
    delete rest.persistToCloud;
    return canonical(rest);
  };
  return strip(item) === strip(sample);
}

/**
 * Bundled samples are starter content. Drop the untouched ones once the account
 * has data of its own, or they would come back in every new browser.
 */
export function dropSamples(local: AppState, seed: AppState, keepPcs: boolean): AppState {
  const used = canonical([local.campaignMembers, local.encounters]);
  return {
    ...local,
    pcs: local.pcs.filter(
      (pc) => keepPcs || !isUntouched(pc, seed.pcs) || used.includes(JSON.stringify(pc.id))
    ),
    notes: local.notes.filter((n) => !isUntouched(n, seed.notes)),
    log: local.log.filter((l) => !isUntouched(l, seed.log)),
  };
}

/**
 * Merges a cloud load into local state. `before` is the ledger from the previous
 * sync (null if this browser has never synced); `after` describes the new load.
 */
export function mergeRemote(
  remote: AppState,
  local: AppState,
  before: Ledger | null,
  after: Ledger
): AppState {
  const localRows = buildCloudRows(local, before ?? after).rows;
  const foreignCampaigns = new Set([
    ...after.foreignCampaignIds,
    ...(before?.foreignCampaignIds ?? []),
  ]);
  const foreignPcs = new Set([...after.foreignPcIds, ...(before?.foreignPcIds ?? [])]);

  const seen = (table: SyncTable, id: string) => Boolean(before && id in before.rows[table]);
  const edited = (table: SyncTable, id: string) => {
    const row = localRows[table].get(id);
    return Boolean(row && before && seen(table, id) && before.rows[table][id] !== row.sig);
  };

  const merge = <T extends { id: string }>(
    remoteItems: T[],
    localItems: T[],
    table: SyncTable,
    isEdited: (id: string) => boolean,
    isForeign: (item: T) => boolean
  ): T[] => {
    const localById = new Map(localItems.map((item) => [item.id, item]));
    const remoteIds = new Set(remoteItems.map((item) => item.id));
    const kept = remoteItems.flatMap((item) => {
      const mine = localById.get(item.id);
      if (!mine) return seen(table, item.id) ? [] : [item];
      return [isEdited(item.id) ? mine : item];
    });
    const added = localItems.filter(
      (item) =>
        !remoteIds.has(item.id) &&
        !isForeign(item) &&
        (!seen(table, item.id) || isEdited(item.id))
    );
    return [...kept, ...added];
  };

  const inForeignCampaign = (item: { campaignId?: string }) =>
    Boolean(item.campaignId && foreignCampaigns.has(item.campaignId));

  const seenEvents = new Map<string, Set<string>>();
  for (const [id, sig] of Object.entries(before?.rows.encounter_events ?? {})) {
    const encounterId = sig.slice(0, sig.lastIndexOf(":"));
    seenEvents.set(encounterId, (seenEvents.get(encounterId) ?? new Set()).add(id));
  }
  const localEncounters = new Map(local.encounters.map((e) => [e.id, e]));
  const encounterEdited = (id: string) => {
    if (edited("encounters", id)) return true;
    if (!seen("encounters", id)) return false;
    const events = localEncounters.get(id)?.eventLog ?? [];
    const known = seenEvents.get(id) ?? new Set();
    return events.length !== known.size || events.some((e) => !known.has(e.id));
  };

  const campaigns = merge(
    remote.campaigns,
    local.campaigns,
    "campaigns",
    (id) => edited("campaigns", id),
    (c) => foreignCampaigns.has(c.id)
  );
  const pcs = merge(
    remote.pcs,
    local.pcs,
    "pcs",
    (id) => edited("pcs", id) || edited("player_pcs", id),
    (pc) => foreignPcs.has(pc.id)
  );

  const remotePcIds = new Set(remote.pcs.map((pc) => pc.id));
  const localPcIds = new Set(local.pcs.map((pc) => pc.id));
  const useLocalMembership = (pcId: string) => {
    if (!remotePcIds.has(pcId)) return true;
    if (!before || foreignPcs.has(pcId) || !localPcIds.has(pcId) || !seen("pcs", pcId)) return false;
    return before.rows.pc_assignments[pcId] !== localRows.pc_assignments.get(pcId)?.sig;
  };
  const pcIds = new Set(pcs.map((pc) => pc.id));
  const campaignIds = new Set(campaigns.map((c) => c.id));
  const campaignMembers = [
    ...remote.campaignMembers.filter((m) => !useLocalMembership(m.pcId)),
    ...local.campaignMembers.filter((m) => useLocalMembership(m.pcId)),
  ].filter((m) => pcIds.has(m.pcId) && campaignIds.has(m.campaignId));

  const customMonsters = merge(
    remote.monsters.filter((m) => m.source === "Custom"),
    local.monsters.filter((m) => m.source === "Custom"),
    "user_monsters",
    (id) => edited("user_monsters", id),
    () => false
  );

  // The active campaign is the one open on the DM pages, so it must be the user's own.
  const { led } = groupCampaigns(campaigns);
  const activeCampaignId =
    led.find((c) => c.id === local.activeCampaignId)?.id ?? (led.length === 1 ? led[0].id : null);

  return {
    ...local,
    campaigns,
    campaignMembers,
    pcs,
    encounters: merge(
      remote.encounters,
      local.encounters,
      "encounters",
      encounterEdited,
      inForeignCampaign
    ),
    notes: merge(remote.notes, local.notes, "notes", (id) => edited("notes", id), inForeignCampaign),
    log: merge(remote.log, local.log, "log_entries", (id) => edited("log_entries", id), inForeignCampaign),
    monsters: [...local.monsters.filter((m) => m.source !== "Custom"), ...customMonsters],
    activeCampaignId,
  };
}
