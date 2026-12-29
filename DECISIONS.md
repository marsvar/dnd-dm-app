# Architecture Decision Records

Decisions made about this project. Record a new entry whenever a significant architectural or product decision is made.

---

## Event-driven encounter engine

**Date:** Pre-2026-03-01 (at project inception)

**Decision:** All runtime changes during live combat are expressed as events. The encounter state is a pure projection of a base snapshot + event log. No component may mutate participant state directly in live mode.

**Reasoning:** An append-only event log makes the app testable (pure functions), undoable (pop or compensate the last event), debuggable (inspect the log), and persistable (serialize base + log). The alternative — direct mutation — produces correct state but makes undo, recovery, and testing significantly harder. The cost is a slightly more verbose dispatch pattern, which is worth it.

**Alternatives considered:** Direct state mutation with explicit undo stack (rejected: undo stack is a second source of truth and can diverge); CQRS with separate read/write models (rejected: over-engineering for a local-first app).

**Consequences:** Every new live-mode behaviour requires an event type and a reducer case. Discipline required to keep components from bypassing events.

---

## SRD-only content

**Date:** Pre-2026-03-01 (at project inception)

**Decision:** All seed data (monsters, spells, conditions) must be sourced from the D&D SRD (Systems Reference Document). No copyrighted text from core rulebooks.

**Reasoning:** Distributing or displaying copyrighted D&D content (Monster Manual, PHB) without a license would be a legal risk. The SRD covers the most common monsters and rules needed for a functional combat tracker. DMs can add custom monsters.

**Alternatives considered:** Include full copyrighted content and keep the app private (rejected: fragile, limits future sharing); license content through DMs Guild (rejected: cost and complexity for a personal tool).

**Consequences:** Some well-known monsters are absent or incomplete. DMs must add custom entries for non-SRD content.

---

## Local-first, no auth in v1

**Date:** Pre-2026-03-01 (at project inception)

**Decision:** All data lives in `localStorage`. No backend, no user accounts, no network required in v1.

**Reasoning:** Adding auth before the DM core loop is proven creates unnecessary complexity. A local-first app is fast, works offline, and has no privacy/GDPR concerns until data leaves the browser. The event-driven architecture makes a future sync layer straightforward to add.

**Alternatives considered:** Supabase from day one (rejected: unnecessary complexity before core loop is stable; disabled Supabase config is in `_disabled/`); file-based persistence (rejected: localStorage is simpler and universally available in browsers).

**Consequences:** No multi-device sync. Data is lost if localStorage is cleared. Multi-player collaboration is deferred to a later phase.

---

## No new packages without justification

**Date:** Pre-2026-03-01 (at project inception)

**Decision:** The approved dependency set is: `lucide-react` (icons), `clsx` + `tailwind-merge` (class composition via `cn()`), `@radix-ui/react-dialog` (accessible dialogs). Any new package requires explicit justification in the PR or commit.

**Reasoning:** Dependency creep in a fast-moving project leads to bundle bloat, security surface area, and future upgrade friction. The current set covers the vast majority of UI needs. The constraint forces simpler solutions first.

**Alternatives considered:** Shadcn/ui (deferred: would be a good later choice but adds many components at once); Zustand (deferred: React Context is sufficient for current scale).

**Consequences:** Occasionally more verbose code. The constraint is intentional.

---

## Conditions as string[] (not rich objects)

**Date:** 2026-03-01 (clarified during audit)

**Decision:** `EncounterParticipant.conditions` is `string[]` (condition names only), not an array of rich objects with id, source, duration.

**Reasoning:** Rich condition objects were in the original design spec but would add significant complexity: stable IDs for removal, duration tracking per condition, source tracking. For a combat tracker, the most common operations are "add condition" and "remove condition." A string array with `CONDITIONS_SET` (replacing the whole array) is simple, fast, and reversible via undo. Duration tracking is DM judgment anyway.

**Alternatives considered:** Rich condition objects with stable IDs (deferred: higher complexity, unclear benefit for current use case); per-condition events CONDITION_ADDED/CONDITION_REMOVED (replaced by: `CONDITIONS_SET` which atomically replaces the array, simpler reducer logic).

**Consequences:** No per-condition duration tracking. No condition source attribution. Both can be added to `notes` fields instead.

---

## DM tool with interactive player companion

**Date:** 2026-03-01 (initially "read-only companion"; revised 2026-03-01 to "interactive")

> The PIN part was replaced on 2026-12-29, see “The DM decides who plays a character”.

**Decision:** This is a DM tool with an interactive player companion. The DM view is primary. Each player gets PIN-gated access to their own character. Players can edit their PC sheet, record rolls (digital d20 or manual entry) during and outside of combat, and follow the encounter view. Full real-time multi-device collaboration is still deferred (requires backend sync).

**Reasoning:** Player PC editing was already functional (same `updatePc` path the DM uses). Adding PIN gating and roll recording is low complexity and high table value. The "read-only" framing was premature — local-first apps can safely give each player write access to their own PC without multi-device sync. Rolls recorded to the `ROLL_RECORDED` event log give the DM visibility without extra coordination.

**PIN design:** Each `Pc` has an optional `pin?: string | null` field. The DM sets it (plain-text, consistent with DM PIN pattern). Players enter it once per session. No hashing needed at this scale (local-first, same-table, no real auth threat model).

**Alternatives considered:** OAuth/real auth from day one (rejected: vastly over-engineered for a local-first tool used by one group); PIN-per-device (rejected: unnecessary complexity); no player input (rejected: player edit of their own PC is low risk and expected).

**Consequences:** Player view reads and writes DM-owned data via shared `appStore`. In the future, a separate read/write path per device will be needed for multi-device sync (Supabase RLS per PC, PINs become Supabase auth tokens).

---

## Entity tables as authoritative source for campaigns/pcs/campaign_members (Phase 2a)

**Date:** 2026-03-20 (implemented; documented 2026-03-27)

**Decision:** Campaigns, PCs, and campaign_members are mirrored to dedicated Supabase tables (`campaigns`, `pcs`, `campaign_members`) in addition to the full-state blob in `user_app_state`. The entity tables are authoritative for these entities; the blob is authoritative for everything else (encounters, notes, monsters, log).

**Reasoning:** The full blob approach stores all DM state in one JSON column, which works well for DM-only data. Player access requires per-entity RLS so players can read only their own PC. Row-level security is not possible on a single opaque JSON blob. Entity tables enable proper Supabase RLS policies per entity type.

**Implementation:** `syncEntityTables()` upserts all three entity types after every state change (500ms debounce). `fetchEntityTables()` fetches on auth events and overlays the remote blob. Orphan cleanup runs on sync to handle deleted rows.

**Consequences:** Two sync targets per save (blob + entity tables). Entity table fetch can fail independently of blob fetch (both are non-fatal). The `data` column on the `pcs` table stores the full PC object as JSONB, allowing the entity row to be the single source without duplication.

---

## mergeLocalOnlyPcs preserves unsynced new PCs (race condition fix)

**Date:** 2026-03-27

**Decision:** `mergeLocalOnlyPcs(remote, local)` must preserve not only explicitly local-only PCs (`persistToCloud === false`) but also any PC that exists in local state but is absent from remote state (i.e. newly added PCs that haven't completed their Supabase sync yet).

**Reasoning:** There is an inherent race condition between: (a) the user adding a PC — saved to localStorage immediately, Supabase sync debounced 500ms — and (b) `fetchRemoteState` completing on `INITIAL_SESSION` and overwriting state. If the remote fetch wins, any new PC with `persistToCloud: true` that hasn't yet synced is silently wiped. The fix: treat "local PC not present in remote" as a signal that the PC is newly added and must survive the overlay.

**Alternatives considered:** Timestamp-based merge (rejected: requires `updatedAt` on all PCs, adds complexity); blocking remote fetch until sync completes (rejected: makes initial load async and dependent on Supabase availability); explicit "pending sync" flag on PCs (rejected: adds state that must be cleaned up; the ID-presence check is equivalent and simpler).

**Consequences:** If a PC is deleted from another device between sessions, it will be "resurrected" by the local state until the next page load after the deletion has synced. Acceptable trade-off: silent data loss (the original bug) is worse than a stale resurrection that resolves on next refresh.

---

## Row-level cloud sync with a local ledger

**Date:** 2026-12-29. Replaces "Entity tables as authoritative source (Phase 2a)" and "mergeLocalOnlyPcs preserves unsynced new PCs".

**Decision:** Each browser keeps a ledger of the cloud rows it has seen, with a signature of their content. Saves write only rows whose signature changed and delete only rows in the ledger. Loads use the ledger to tell a new local item from one deleted elsewhere, and a local edit from stale data.

**Reasoning:** The old sync upserted everything and deleted every remote row missing locally, without checking errors. A slow load could delete all campaigns, one invalid id blocked every PC, and a failed save looked like a successful one.

**Alternatives considered:** `updated_at` on every entity (rejected: does not cover deletes, and depends on device clocks); a sync library (rejected: large dependency for eight tables).

**Consequences:** If two devices edit the same item, the one that saves last wins for that item. Bundled sample PCs become real PCs in a new account, and untouched samples are dropped from accounts that already have data.

---

## Players read a snapshot, not the DM's data

**Date:** 2026-12-29

> `list_open_characters()`, `claim_character()` and the PIN were replaced the same day, see the next entry.

**Decision:** Row level security gives a player the campaign, their own characters and `campaign_player_view`. Notes, log, encounters, encounter events and other characters are for DMs only. A party character nobody plays yet is listed by `list_open_characters()` without its sheet, and `claim_character()` checks the PIN in the database and assigns the character to the player.

**Reasoning:** Players could read everything in the campaign, including DM notes, exact monster HP and every PIN, because the player pages filtered it in the browser. A filter in the browser protects nothing.

**Consequences:** Whatever a player page needs about others must be added to the snapshot. A character opened with a PIN now belongs to that account, so its changes are saved. The DM can free it by taking it out of the party and adding it back.

---

## The DM decides who plays a character, and the role follows the campaign

**Date:** 2026-12-29

**Decision:** There is no global DM/Player choice and no PIN. One list shows the campaigns you lead and the campaigns you play in, and opening one gives you that role. The DM gives a character to a player with an invite link for that character, or with "Played by" on the Party page, where it can also be swapped or taken back. A player can only read characters assigned to them.

**Reasoning:** The same person can lead one campaign and play in another. The global choice said nothing about what they could access, and a PIN is a shared secret on top of an account that already identifies the player.

**Consequences:** `pc_assignments` alone decides who may read a character. Having created it no longer gives access, so a swap takes effect at once in the database. A page the player already has open keeps its copy until it reloads. A used link does not bring a character back after the DM took it.
