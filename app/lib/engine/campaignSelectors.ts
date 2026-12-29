import type { AppState, Campaign, Pc } from "../models/types";

/** Your role follows the campaign: you lead your own and play in the rest. */
export const isLedCampaign = (campaign: Campaign) => campaign.role !== "player";

export function groupCampaigns(campaigns: Campaign[]): { led: Campaign[]; played: Campaign[] } {
  return {
    led: campaigns.filter(isLedCampaign),
    played: campaigns.filter((c) => !isLedCampaign(c)),
  };
}

/** The campaign the DM pages show, or null when none that you lead is open. */
export function getOpenLedCampaign(state: AppState): Campaign | null {
  return state.campaigns.find((c) => c.id === state.activeCampaignId && isLedCampaign(c)) ?? null;
}

/** The party of one campaign. In a campaign you play in, that is your own characters. */
export function getPartyPcs(
  state: Pick<AppState, "pcs" | "campaignMembers">,
  campaignId: string | null
): Pc[] {
  const inParty = new Set(
    state.campaignMembers.filter((m) => m.campaignId === campaignId).map((m) => m.pcId)
  );
  return state.pcs.filter((pc) => inParty.has(pc.id));
}

/** Characters that are not in any party. */
export function getUnplacedPcs(state: Pick<AppState, "pcs" | "campaignMembers">): Pc[] {
  const placed = new Set(state.campaignMembers.map((m) => m.pcId));
  return state.pcs.filter((pc) => !placed.has(pc.id));
}
