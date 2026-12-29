import { beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { AppState, Encounter, Pc } from "../../models/types.ts";
import { createCloudSync, type CloudStatus } from "../cloudSync.ts";
import type { Ledger } from "../cloudRows.ts";

const DM = "11111111-1111-4111-8111-111111111111";
const PLAYER = "22222222-2222-4222-8222-222222222222";
const uid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const CAMPAIGN = uid(1);
const AT = "2026-03-23T10:00:00Z";

const pc = (id: string, name = id) => ({ id, name, currentHp: 10 }) as unknown as Pc;

const seed: AppState = {
  version: 8,
  monsters: [],
  pcs: [pc("pc-riven", "Riven")],
  encounters: [],
  notes: [{ id: "note-sample", title: "Sample", body: "", tags: [], createdAt: AT }],
  log: [],
  campaigns: [],
  campaignMembers: [],
  activeCampaignId: null,
};

type DbRow = Record<string, unknown>;

/** In-memory stand-in for the tables, with the constraints the sync relies on. */
class FakeDb {
  tables: Record<string, DbRow[]> = {};
  writes: string[] = [];
  failReads = false;
  rejectIds = new Set<string>();
  maxRows = 1000;

  rows(table: string) {
    return (this.tables[table] ??= []);
  }

  client(): SupabaseClient {
    return { from: (table: string) => this.query(table) } as unknown as SupabaseClient;
  }

  private query(table: string) {
    const key = table === "pc_assignments" ? "pc_id" : "id";
    const filters: Array<(row: DbRow) => boolean> = [];
    let run: () => { data?: DbRow[]; error: { message: string; code?: string } | null; count?: number };
    const order: string[] = [];
    let range: [number, number] = [0, Infinity];
    const matching = () => this.rows(table).filter((r) => filters.every((f) => f(r)));

    const builder = {
      select: () => {
        run ??= () => {
          if (this.failReads) return { error: { message: "offline" } };
          const all = matching().sort((a, b) => {
            const column = order.find((c) => a[c] !== b[c]);
            return column ? ((a[column] as string) < (b[column] as string) ? -1 : 1) : 0;
          });
          const end = Math.min(range[1] + 1, range[0] + this.maxRows);
          return { data: structuredClone(all.slice(range[0], end)), error: null, count: all.length };
        };
        return builder;
      },
      order: (column: string) => (order.push(column), builder),
      range: (a: number, b: number) => ((range = [a, b]), builder),
      eq: (column: string, value: unknown) => (filters.push((r) => r[column] === value), builder),
      in: (column: string, values: unknown[]) => (
        filters.push((r) => values.includes(r[column])), builder
      ),
      upsert: (rows: DbRow[], options: { ignoreDuplicates?: boolean }) => {
        run = () => {
          if (rows.some((r) => this.rejectIds.has(String(r[key])))) {
            return { error: { message: "rejected", code: "22P02" } };
          }
          this.writes.push(`upsert ${table} ${rows.length}`);
          for (const row of structuredClone(rows)) {
            const existing = this.rows(table).find((r) => r[key] === row[key]);
            if (!existing) this.rows(table).push(row);
            else if (!options.ignoreDuplicates) Object.assign(existing, row);
          }
          return { error: null };
        };
        return builder;
      },
      update: (values: DbRow) => {
        run = () => {
          this.writes.push(`update ${table}`);
          const hit = matching();
          hit.forEach((r) => Object.assign(r, structuredClone(values)));
          return { data: hit, error: null };
        };
        return builder;
      },
      delete: () => {
        run = () => {
          const gone = new Set(matching());
          this.writes.push(`delete ${table} ${gone.size}`);
          this.tables[table] = this.rows(table).filter((r) => !gone.has(r));
          return { error: null };
        };
        return builder;
      },
      then: (resolve: (value: unknown) => unknown, reject?: (reason: unknown) => unknown) =>
        Promise.resolve()
          .then(() => run())
          .then(resolve, reject),
    };
    return builder;
  }
}

class Browser {
  state: AppState;
  ledger: Ledger | null = null;
  status: CloudStatus = { kind: "off" };
  backups = new Map<string, { state: AppState; ledger: Ledger }>();
  private ids = 0;
  private prefix: number;
  sync;

  constructor(db: FakeDb, prefix: number, initial: AppState = seed) {
    this.prefix = prefix;
    this.state = structuredClone(initial);
    this.sync = createCloudSync({
      supabase: db.client(),
      seed,
      normalize: (s) => s,
      newId: () => uid(this.prefix * 1000 + ++this.ids),
      getState: () => this.state,
      applyState: (update) => void (this.state = update(this.state)),
      withLock: (task) => task(),
      readLedger: () => this.ledger,
      writeLedger: (l) => void (this.ledger = structuredClone(l)),
      switchUser: (from, to) => {
        this.backups.set(from.userId, { state: this.state, ledger: from });
        return this.backups.get(to) ?? null;
      },
      onStatus: (s) => void (this.status = s),
    });
  }

  async open(userId = DM) {
    await this.sync.signIn(userId);
    await this.sync.save();
  }

  async edit(change: Partial<AppState>) {
    this.state = { ...this.state, ...change };
    await this.sync.save();
  }
}

const encounter = (id: string, over: Partial<Encounter> = {}): Encounter => ({
  id,
  name: "Ambush",
  campaignId: CAMPAIGN,
  round: 1,
  isRunning: false,
  activeParticipantId: null,
  participants: [],
  eventLog: [],
  ...over,
});

const campaign = { id: CAMPAIGN, name: "C", createdAt: AT };
const party: AppState = {
  ...seed,
  campaigns: [campaign],
  activeCampaignId: CAMPAIGN,
  pcs: [pc(uid(10), "Zoe")],
  campaignMembers: [{ id: uid(10), campaignId: CAMPAIGN, pcId: uid(10) }],
  encounters: [encounter(uid(20))],
  notes: [{ id: uid(30), title: "N", body: "", tags: [], createdAt: AT, campaignId: CAMPAIGN }],
};

describe("cloud sync", () => {
  let db: FakeDb;
  const browsers: Browser[] = [];
  const browser = (prefix: number, initial?: AppState) => {
    const b = new Browser(db, prefix, initial);
    browsers.push(b);
    return b;
  };

  beforeEach(() => {
    browsers.splice(0).forEach((b) => b.sync.dispose());
    db = new FakeDb();
  });

  it("uploads everything and a new browser gets it back", async () => {
    const a = browser(1, party);
    await a.open();
    assert.equal(a.status.kind, "saved");

    const b = browser(2);
    await b.open();
    assert.deepEqual(b.state.pcs.map((p) => p.name), ["Zoe"]);
    assert.equal(b.state.encounters.length, 1);
    assert.deepEqual(b.state.notes.map((n) => n.title), ["N"]);
    assert.equal(b.state.activeCampaignId, CAMPAIGN);
  });

  it("writes nothing when nothing changed", async () => {
    await browser(1, party).open();
    db.writes = [];
    const b = browser(2);
    await b.open();
    await b.open();
    assert.deepEqual(db.writes, []);
  });

  it("writes and deletes nothing when the cloud cannot be loaded", async () => {
    await browser(1, party).open();
    db.writes = [];
    db.failReads = true;
    const b = browser(2);
    await b.open();
    b.sync.dispose();
    assert.deepEqual(db.writes, []);
    assert.equal(b.status.kind, "error");
  });

  it("does not delete rows when a save was queued before the load finished", async () => {
    await browser(1, party).open();
    const b = browser(2);
    await Promise.all([b.sync.save(), b.sync.signIn(DM), b.sync.save()]);
    assert.equal(db.rows("campaigns").length, 1);
    assert.equal(db.rows("pcs").length, 1);
  });

  it("keeps edits and items that never reached the cloud", async () => {
    const a = browser(1, party);
    await a.open();
    a.state = {
      ...a.state,
      pcs: [{ ...a.state.pcs[0], currentHp: 3 }, pc(uid(11), "New")],
      encounters: [...a.state.encounters, encounter(uid(21))],
    };
    await a.open(); // reload before the edit was saved
    assert.equal(a.state.pcs[0].currentHp, 3);
    assert.equal(a.state.encounters.length, 2);
    assert.equal(db.rows("encounters").length, 2);
  });

  it("carries a delete to other browsers instead of bringing the row back", async () => {
    const a = browser(1, party);
    const b = browser(2);
    await a.open();
    await b.open();
    await a.edit({ notes: [] });
    assert.equal(db.rows("notes").length, 0);
    await b.open();
    assert.deepEqual(b.state.notes, []);
    assert.equal(db.rows("notes").length, 0);
  });

  it("does not delete rows added by another browser since the last load", async () => {
    const a = browser(1, party);
    const b = browser(2);
    await a.open();
    await b.open();
    await a.edit({ pcs: [...a.state.pcs, pc(uid(12), "Late")] });
    await b.edit({ activeCampaignId: null });
    assert.equal(db.rows("pcs").length, 2);
  });

  it("uploads used samples under a valid id and drops untouched ones", async () => {
    const riven = seed.pcs[0];
    await browser(1, {
      ...party,
      pcs: [...party.pcs, riven],
      encounters: [
        encounter(uid(20), {
          participants: [{ id: "p1", refId: "pc-riven" } as Encounter["participants"][0]],
        }),
      ],
    }).open();
    const stored = db.rows("pcs").find((r) => r.name === "Riven");
    assert.ok(stored && stored.id !== "pc-riven");
    const baseline = db.rows("encounters")[0].baseline as Encounter;
    assert.equal(baseline.participants[0].refId, stored.id);

    const b = browser(2);
    await b.open();
    assert.equal(b.state.pcs.filter((p) => p.name === "Riven").length, 1);
  });

  it("asks for a campaign, then saves what was waiting", async () => {
    const a = browser(1, { ...seed, encounters: [encounter(uid(20), { campaignId: undefined })] });
    await a.open();
    assert.equal(a.status.kind, "needs-campaign");
    assert.equal(db.rows("encounters").length, 0);
    await a.edit({ campaigns: [campaign] });
    assert.equal(a.status.kind, "saved");
    assert.equal(db.rows("encounters")[0].campaign_id, CAMPAIGN);
  });

  it("one rejected row is reported and does not block the others", async () => {
    db.rejectIds.add(uid(11));
    const a = browser(1, { ...party, pcs: [...party.pcs, pc(uid(11), "Bad")] });
    await a.open();
    a.sync.dispose();
    assert.equal(a.status.kind, "error");
    assert.deepEqual(db.rows("pcs").map((r) => r.name), ["Zoe"]);
    assert.equal(db.rows("encounters").length, 1);
  });

  it("restores events in order across pages, and undo removes the last one", async () => {
    db.maxRows = 2;
    const eventLog: Encounter["eventLog"] = [
      { id: uid(40), at: AT, t: "COMBAT_STARTED" },
      { id: uid(41), at: AT, t: "ROUND_SET", value: 4 },
      { id: uid(42), at: AT, t: "ENCOUNTER_COMPLETED" },
    ];
    const a = browser(1, {
      ...party,
      encounters: [encounter(uid(20), { eventLog, status: "completed" })],
    });
    await a.open();
    const b = browser(2);
    await b.open();
    assert.deepEqual(b.state.encounters[0].eventLog, eventLog);
    assert.equal(b.state.encounters[0].status, "completed");
    assert.notEqual(b.state.encounters[0].eventLogBase?.status, "completed");

    await a.edit({ encounters: [encounter(uid(20), { eventLog: eventLog.slice(0, 2) })] });
    assert.deepEqual(db.rows("encounter_events").map((r) => r.seq), [0, 1]);
  });

  it("reads events saved without seq or a matching row id, and can undo them", async () => {
    const a = browser(1, { ...party, encounters: [encounter(uid(20), { eventLog: [] })] });
    await a.open();
    const event = (id: number, second: number, value: number) => ({
      id: uid(id), at: `2026-01-01T00:00:0${second}.000Z`, t: "ROUND_SET" as const, value,
    });
    // One batch, as the old app wrote it: same created_at, ids made by the database.
    db.rows("encounter_events").push(
      { id: uid(51), encounter_id: uid(20), event: event(41, 2, 5), seq: 0, created_at: AT },
      { id: uid(52), encounter_id: uid(20), event: event(42, 1, 4), seq: 0, created_at: AT }
    );

    const values = (log: Encounter["eventLog"]) => log.map((e) => (e.t === "ROUND_SET" ? e.value : null));
    const b = browser(2);
    await b.open();
    const loaded = b.state.encounters[0];
    assert.deepEqual(values(loaded.eventLog), [4, 5]);

    await b.edit({ encounters: [{ ...loaded, eventLog: loaded.eventLog.slice(0, 1) }] });
    assert.deepEqual(db.rows("encounter_events").map((row) => row.id), [uid(52)]);

    await b.edit({
      encounters: [{ ...loaded, eventLog: [loaded.eventLog[0], event(43, 3, 6)] }],
    });
    const c = browser(3);
    await c.open();
    assert.deepEqual(values(c.state.encounters[0].eventLog), [4, 6]);
  });

  it("keeps characters when their campaign is deleted", async () => {
    const other = { id: uid(2), name: "Other", createdAt: AT };
    const a = browser(1, { ...party, campaigns: [campaign, other] });
    await a.open();
    await a.edit({
      campaigns: [other],
      campaignMembers: [],
      encounters: [],
      notes: [],
      activeCampaignId: null,
    });
    assert.equal(db.rows("pcs")[0].campaign_id, other.id);
    assert.ok(
      db.writes.indexOf("update pcs") < db.writes.lastIndexOf("delete campaigns 1"),
      "the PC must move before the cascade"
    );
  });

  it("lets a player keep the PC they own, and update only that one", async () => {
    await browser(1, party).open();
    db.rows("pcs")[0].created_by = PLAYER;
    db.rows("pc_assignments")[0].user_id = PLAYER;

    const dm = browser(2);
    await dm.open();
    await dm.edit({ pcs: [{ ...dm.state.pcs[0], currentHp: 5 }] });
    assert.equal(db.rows("pcs")[0].created_by, PLAYER);
    assert.equal(db.rows("pc_assignments")[0].user_id, PLAYER);

    const player = browser(3);
    await player.open(PLAYER);
    db.writes = [];
    await player.edit({ pcs: [{ ...player.state.pcs[0], currentHp: 1 }], notes: [], campaigns: [] });
    assert.deepEqual(db.writes, ["update pcs"]);
    assert.equal((db.rows("pcs")[0].data as Pc).currentHp, 1);
  });

  it("clears the DM's data from a player's browser when the player may no longer read it", async () => {
    await browser(1, party).open();
    db.rows("pc_assignments")[0].user_id = PLAYER;
    const player = browser(3);
    await player.open(PLAYER);
    assert.equal(player.state.notes.length, 1);

    // What row level security leaves for a player.
    for (const table of ["notes", "encounters", "log_entries"]) db.tables[table] = [];
    db.writes = [];
    await player.open(PLAYER);
    assert.deepEqual(
      [player.state.notes, player.state.encounters, player.state.log].map((l) => l.length),
      [0, 0, 0]
    );
    assert.deepEqual(player.state.pcs.map((p) => p.name), ["Zoe"]);
    // The role follows the campaign, and one they play in is never open on the DM pages.
    assert.equal(player.state.campaigns[0].role, "player");
    assert.equal(player.state.activeCampaignId, null);
    assert.deepEqual(db.writes, []);
  });

  it("removes a character from the player's browser when the DM takes it back", async () => {
    await browser(1, party).open();
    db.rows("pc_assignments")[0].user_id = PLAYER;
    const player = browser(3);
    await player.open(PLAYER);
    assert.equal(player.state.pcs.length, 1);

    // What row level security leaves once the character belongs to someone else.
    db.tables.pcs = [];
    db.tables.pc_assignments = [];
    db.writes = [];
    await player.open(PLAYER);
    assert.deepEqual(player.state.pcs, []);
    assert.deepEqual(db.writes, []);
  });

  it("does not hand one user's data to the next user of the browser", async () => {
    const a = browser(1, party);
    await a.open();
    a.sync.signOut();
    await a.open(PLAYER);
    // The fake has no row level security, so the DM's campaign is readable but foreign.
    db.writes = [];
    await a.sync.save();
    assert.deepEqual(db.writes, []);
    assert.equal(db.rows("campaigns")[0].dm_user_id, DM);
    assert.ok(a.backups.has(DM));
  });
});
