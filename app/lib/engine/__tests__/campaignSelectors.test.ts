import test from "node:test";
import assert from "node:assert/strict";
import {
  getOpenLedCampaign,
  getPartyPcs,
  getUnplacedPcs,
  groupCampaigns,
} from "../campaignSelectors.ts";
import type { AppState } from "../../models/types.ts";

const state = {
  campaigns: [
    { id: "own", name: "Own", createdAt: "" },
    { id: "theirs", name: "Theirs", createdAt: "", role: "player" },
  ],
  pcs: [{ id: "a" }, { id: "b" }, { id: "c" }],
  campaignMembers: [
    { id: "1", campaignId: "own", pcId: "a" },
    { id: "2", campaignId: "theirs", pcId: "b" },
  ],
  activeCampaignId: "own",
} as unknown as AppState;
const ids = (items: { id: string }[]) => items.map((i) => i.id);

test("campaigns are split by the user's role", () => {
  const { led, played } = groupCampaigns(state.campaigns);
  assert.deepEqual([ids(led), ids(played)], [["own"], ["theirs"]]);
});

test("a campaign you play in never opens the DM pages", () => {
  assert.equal(getOpenLedCampaign(state)?.id, "own");
  assert.equal(getOpenLedCampaign({ ...state, activeCampaignId: "theirs" }), null);
  assert.equal(getOpenLedCampaign({ ...state, activeCampaignId: null }), null);
});

test("each party holds only its own characters", () => {
  assert.deepEqual(ids(getPartyPcs(state, "own")), ["a"]);
  assert.deepEqual(ids(getPartyPcs(state, null)), []);
  assert.deepEqual(ids(getUnplacedPcs(state)), ["c"]);
});
