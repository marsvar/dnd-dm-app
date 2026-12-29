/**
 * Network half of the cloud sync. Loads and saves run one at a time in a queue, and
 * nothing is written until the signed-in user's data has loaded in this session.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import type { AppState, Monster } from "../models/types";
import { buildStateFromRows } from "./normalizedState.ts";
import {
  SYNC_TABLES,
  adoptCampaign,
  assignCloudIds,
  buildCloudRows,
  dropSamples,
  emptyLedger,
  isPlanEmpty,
  ledgerFromRemote,
  mergeRemote,
  planSync,
  type Ledger,
  type Row,
  type SyncPlan,
  type SyncTable,
} from "./cloudRows.ts";

export type CloudStatus =
  | { kind: "off" }
  | { kind: "loading" }
  | { kind: "saving" }
  | { kind: "saved" }
  | { kind: "needs-campaign" }
  | { kind: "error"; detail: string };

/** True until the first load has finished or failed, so local data may be outdated. */
export const isCloudPending = (status: CloudStatus) =>
  status.kind === "off" || status.kind === "loading";

/** PostgREST returns at most 1000 rows per request by default. */
const PAGE_SIZE = 1000;
const WRITE_CHUNK = 100;
const RETRY_MIN_MS = 15_000;
const RETRY_MAX_MS = 300_000;

type DbError = { message: string; code?: string };

const toError = (table: string, error: DbError) => new Error(`${table}: ${error.message}`);

async function fetchAll(
  supabase: SupabaseClient,
  table: string,
  columns: string,
  order: string[]
): Promise<Row[]> {
  const rows: Row[] = [];
  for (;;) {
    let query = supabase.from(table).select(columns, { count: "exact" });
    for (const column of order) query = query.order(column, { ascending: true });
    const { data, error, count } = await query.range(rows.length, rows.length + PAGE_SIZE - 1);
    if (error) throw toError(table, error);
    const page = (data ?? []) as unknown as Row[];
    rows.push(...page);
    // Compare with the count: a server may cap pages lower than we ask.
    if (page.length === 0 || rows.length >= (count ?? 0)) return rows;
  }
}

/**
 * The app used to insert events in one batch without a row id or seq. Order those by
 * their own time, and adopt the row id so that undo deletes the row that exists.
 */
function withRowIds(rows: Row[]): Row[] {
  return rows
    .map((row) => ({ ...row, seq: row.seq as number, event: { ...(row.event as { at: string }), id: row.id } }))
    .sort((a, b) => a.seq - b.seq || a.event.at.localeCompare(b.event.at));
}

export async function fetchCloudState(
  supabase: SupabaseClient,
  userId: string,
  seed: AppState,
  normalize: (state: AppState) => AppState
): Promise<{ remote: AppState; ledger: Ledger }> {
  const [campaigns, pcs, assignments, encounters, events, notes, log, monsters] = await Promise.all([
    fetchAll(supabase, "campaigns", "id, dm_user_id, name, description, created_at", ["created_at", "id"]),
    fetchAll(supabase, "pcs", "id, campaign_id, name, data, created_by, created_at", ["created_at", "id"]),
    fetchAll(supabase, "pc_assignments", "pc_id, campaign_id, user_id, assigned_at", ["pc_id"]),
    fetchAll(supabase, "encounters", "id, campaign_id, name, location, status, baseline, created_at", ["created_at", "id"]),
    fetchAll(supabase, "encounter_events", "id, encounter_id, event, seq, created_at", ["encounter_id", "seq", "id"]),
    fetchAll(supabase, "notes", "id, campaign_id, title, body, tags, created_at", ["created_at", "id"]),
    fetchAll(supabase, "log_entries", "id, campaign_id, encounter_id, text, timestamp, created_at, source", ["timestamp", "id"]),
    fetchAll(supabase, "user_monsters", "id, data", ["created_at", "id"]),
  ]);

  const foreign = new Set(campaigns.filter((c) => c.dm_user_id !== userId).map((c) => c.id));

  type Input = Parameters<typeof buildStateFromRows>[0];
  const built = buildStateFromRows({
    campaigns,
    pcs,
    pcAssignments: assignments,
    encounters,
    encounterEvents: withRowIds(events),
    notes,
    logEntries: log,
    seed,
  } as unknown as Input);
  const remote = normalize({
    ...built,
    campaigns: built.campaigns.map((c) => (foreign.has(c.id) ? { ...c, role: "player" as const } : c)),
    monsters: [
      ...seed.monsters,
      ...monsters.map((m) => ({ ...(m.data as Monster), id: m.id, source: "Custom" as const })),
    ],
  });

  const foreignPcs = pcs.filter((pc) => foreign.has(pc.campaign_id as string)).map((pc) => pc.id);
  const foreignPcSet = new Set(foreignPcs);
  const base: Ledger = {
    ...emptyLedger(userId, seed.version),
    foreignCampaignIds: [...foreign],
    foreignPcIds: foreignPcs,
    playerPcIds: assignments
      .filter((a) => a.user_id === userId && foreignPcSet.has(a.pc_id as string))
      .map((a) => a.pc_id as string),
    pcCampaigns: Object.fromEntries(pcs.map((pc) => [pc.id, pc.campaign_id as string])),
  };
  return { remote, ledger: ledgerFromRemote(remote, base) };
}

/** Writes a plan. Returns the ledger for what was stored, plus any errors. */
export async function pushPlan(
  supabase: SupabaseClient,
  plan: SyncPlan,
  sigs: (table: SyncTable, id: string) => string,
  ledger: Ledger
): Promise<{ ledger: Ledger; errors: Error[] }> {
  const next: Ledger = {
    ...ledger,
    rows: Object.fromEntries(
      SYNC_TABLES.map((t) => [t, { ...ledger.rows[t] }])
    ) as Ledger["rows"],
    pcCampaigns: { ...ledger.pcCampaigns },
  };
  const errors: Error[] = [];

  const markStored = (table: SyncTable, rows: Row[]) => {
    for (const row of rows) {
      next.rows[table][row.id] = sigs(table, row.id);
      if (table === "pcs") next.pcCampaigns[row.id] = row.campaign_id as string;
    }
  };

  const write = async (
    table: SyncTable,
    rows: Row[],
    send: (rows: Row[]) => PromiseLike<{ error: DbError | null }>,
    chunk = WRITE_CHUNK
  ) => {
    for (let i = 0; i < rows.length; i += chunk) {
      const batch = rows.slice(i, i + chunk);
      const { error } = await send(batch);
      if (!error) {
        markStored(table, batch);
      } else if (batch.length > 1 && error.code) {
        // The database rejected a row. Retry singly so it does not block the rest.
        await write(table, batch, send, 1);
      } else {
        errors.push(toError(table, error));
      }
    }
  };

  const remove = async (table: SyncTable, ids: string[], column = "id") => {
    for (let i = 0; i < ids.length; i += WRITE_CHUNK) {
      const batch = ids.slice(i, i + WRITE_CHUNK);
      const { error } = await supabase.from(table).delete().in(column, batch);
      if (error) {
        errors.push(toError(table, error));
        continue;
      }
      for (const id of batch) {
        delete next.rows[table][id];
        if (table === "pcs") delete next.pcCampaigns[id];
      }
    }
  };

  const upsert = (table: SyncTable, extra: Record<string, unknown> = {}) => (rows: Row[]) =>
    supabase.from(table).upsert(rows.map((row) => ({ ...row, ...extra })), { onConflict: "id" });
  const changed = (table: SyncTable) => [...plan[table].inserts, ...plan[table].updates];

  // Undone events go first so their sequence numbers are free again.
  await remove("encounter_events", plan.encounter_events.deletes);
  await write("campaigns", changed("campaigns"), upsert("campaigns", { dm_user_id: ledger.userId }));

  await write("pcs", plan.pcs.inserts, upsert("pcs", { created_by: ledger.userId }));
  for (const row of plan.pcs.updates) {
    // Not an upsert: the PC may have been created by a player, and created_by is fixed.
    const moved = ledger.pcCampaigns[row.id] !== row.campaign_id;
    if (moved) await remove("pc_assignments", [row.id], "pc_id");
    const { id, ...values } = row;
    const { data, error } = await supabase.from("pcs").update(values).eq("id", id).select("id");
    if (error) errors.push(toError("pcs", error));
    else if (data?.length) markStored("pcs", [row]);
    else await write("pcs", [row], upsert("pcs", { created_by: ledger.userId }));
  }

  await remove(
    "pc_assignments",
    [...plan.pc_assignments.deletes, ...plan.pc_assignments.updates.map((r) => r.id)],
    "pc_id"
  );
  // ignoreDuplicates keeps a player's existing claim on the PC.
  await write("pc_assignments", changed("pc_assignments"), (rows) =>
    supabase.from("pc_assignments").upsert(
      rows.map((r) => ({ pc_id: r.id, campaign_id: r.campaign_id, user_id: ledger.userId })),
      { onConflict: "pc_id", ignoreDuplicates: true }
    )
  );

  await write("encounters", changed("encounters"), upsert("encounters"));
  await write("encounter_events", changed("encounter_events"), upsert("encounter_events"));
  await write("notes", changed("notes"), upsert("notes"));
  await write("log_entries", changed("log_entries"), upsert("log_entries"));
  await write("user_monsters", changed("user_monsters"), upsert("user_monsters", { user_id: ledger.userId }));

  for (const row of changed("player_pcs")) {
    const { data, error } = await supabase
      .from("pcs")
      .update({ name: row.name, data: row.data })
      .eq("id", row.id)
      .select("id");
    if (error) errors.push(toError("pcs", error));
    else if (!data?.length) errors.push(new Error("pcs: character is no longer available"));
    else markStored("player_pcs", [row]);
  }

  // Deletes come last, campaigns at the very end: they cascade, and PCs that
  // outlive their campaign must have moved out first.
  if (errors.length === 0) {
    await remove("log_entries", plan.log_entries.deletes);
    await remove("notes", plan.notes.deletes);
    await remove("encounters", plan.encounters.deletes);
    await remove("pcs", plan.pcs.deletes);
    await remove("user_monsters", plan.user_monsters.deletes);
    if (errors.length === 0) await remove("campaigns", plan.campaigns.deletes);
  }

  return { ledger: next, errors };
}

export type CloudSyncDeps = {
  supabase: SupabaseClient;
  seed: AppState;
  normalize: (state: AppState) => AppState;
  newId: () => string;
  getState: () => AppState;
  /** Must update getState() and local storage before returning. */
  applyState: (update: (prev: AppState) => AppState) => void;
  /** Keeps two tabs from syncing at once. */
  withLock: (task: () => Promise<void>) => Promise<void>;
  /** Null when there is none, or when it does not belong to the current local state. */
  readLedger: () => Ledger | null;
  writeLedger: (ledger: Ledger) => void;
  /** Puts one user's local data aside and returns the next user's, if any. */
  switchUser: (from: Ledger, toUserId: string) => { state: AppState; ledger: Ledger } | null;
  onStatus: (status: CloudStatus) => void;
};

export type CloudSync = {
  signIn: (userId: string) => Promise<void>;
  signOut: () => void;
  save: () => Promise<void>;
  retry: () => Promise<void>;
  /** Loads again, for changes made by someone else. */
  reload: () => Promise<void>;
  dispose: () => void;
};

export function createCloudSync(deps: CloudSyncDeps): CloudSync {
  let userId: string | null = null;
  let loadedUserId: string | null = null;
  let queue: Promise<void> = Promise.resolve();
  let retryTimer: ReturnType<typeof setTimeout> | null = null;
  let retryDelay = RETRY_MIN_MS;
  let disposed = false;

  const enqueue = (task: () => Promise<void>) => {
    queue = queue.then(async () => {
      if (disposed) return;
      try {
        await deps.withLock(task);
      } catch (error) {
        fail(error);
      }
    });
    return queue;
  };

  const clearRetry = () => {
    if (retryTimer) clearTimeout(retryTimer);
    retryTimer = null;
  };

  const fail = (error: unknown) => {
    if (disposed) return;
    deps.onStatus({ kind: "error", detail: error instanceof Error ? error.message : String(error) });
    clearRetry();
    retryTimer = setTimeout(() => void retry(), retryDelay);
    retryDelay = Math.min(retryDelay * 2, RETRY_MAX_MS);
  };

  const load = async (forUser: string) => {
    if (userId !== forUser) return;
    if (loadedUserId !== forUser) deps.onStatus({ kind: "loading" });
    const { remote, ledger: after } = await fetchCloudState(
      deps.supabase,
      forUser,
      deps.seed,
      deps.normalize
    );
    if (disposed || userId !== forUser) return;

    let before = deps.readLedger();
    let replacement: AppState | null = null;
    if (before && before.userId !== forUser) {
      const restored = deps.switchUser(before, forUser);
      before = restored?.ledger ?? null;
      replacement = restored?.state ?? deps.seed;
    }
    const isNewAccount = !before && !remote.campaigns.length && !remote.pcs.length;
    deps.applyState((prev) => {
      const local = assignCloudIds(
        dropSamples(replacement ?? prev, deps.seed, isNewAccount),
        deps.newId
      );
      return mergeRemote(remote, local, before, after);
    });
    deps.writeLedger(after);
    loadedUserId = forUser;
    // The state change schedules a save, which reports the final status.
  };

  const saveNow = async (forUser: string) => {
    if (userId !== forUser || loadedUserId !== forUser) return;
    const ledger = deps.readLedger();
    if (!ledger || ledger.userId !== forUser) {
      // Local storage was cleared under us; reload before writing anything.
      loadedUserId = null;
      return load(forUser);
    }
    if (adoptCampaign(deps.getState(), ledger) !== deps.getState()) {
      deps.applyState((prev) => adoptCampaign(prev, ledger));
    }
    const { rows, unplaced, multiCampaignPcs } = buildCloudRows(deps.getState(), ledger);
    const plan = planSync(rows, ledger);
    if (!isPlanEmpty(plan)) {
      deps.onStatus({ kind: "saving" });
      const result = await pushPlan(
        deps.supabase,
        plan,
        (table, id) => rows[table].get(id)?.sig ?? "",
        ledger
      );
      if (disposed || userId !== forUser) return;
      deps.writeLedger(result.ledger);
      if (result.errors.length) throw result.errors[0];
    }
    clearRetry();
    retryDelay = RETRY_MIN_MS;
    if (multiCampaignPcs) {
      deps.onStatus({
        kind: "error",
        detail: "A character can only be saved in one campaign at a time.",
      });
    } else {
      deps.onStatus({ kind: unplaced ? "needs-campaign" : "saved" });
    }
  };

  const save = async () => {
    const forUser = userId;
    if (forUser) await enqueue(() => saveNow(forUser));
  };

  const retry = async () => {
    const forUser = userId;
    if (!forUser) return;
    if (loadedUserId === forUser) return save();
    await enqueue(() => load(forUser));
  };

  return {
    signIn: async (nextUserId) => {
      userId = nextUserId;
      await enqueue(() => load(nextUserId));
    },
    signOut: () => {
      userId = null;
      loadedUserId = null;
      clearRetry();
      deps.onStatus({ kind: "off" });
    },
    save,
    retry,
    reload: async () => {
      const forUser = userId;
      if (forUser) await enqueue(() => load(forUser));
    },
    dispose: () => {
      disposed = true;
      clearRetry();
    },
  };
}
