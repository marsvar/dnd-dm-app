import type { SupabaseClient } from "@supabase/supabase-js";
import type { CampaignMember, ParticipantVisual, Pc } from "../models/types";

/** A party character no player has taken yet, as `list_open_characters` returns it. */
export type OpenCharacter = {
  pc_id: string;
  campaign_id: string;
  name: string;
  player_name: string | null;
  race: string | null;
  class_name: string | null;
  level: string | null;
  visual: ParticipantVisual | null;
  has_pin: boolean;
};

export type CharacterChoice = {
  id: string;
  name: string;
  playerName: string;
  race: string;
  className: string;
  level: number;
  visual?: ParticipantVisual;
  hasPin: boolean;
  /** Not taken yet: the database checks the PIN and assigns the character. */
  isOpen: boolean;
};

/** Everything on the "Who are you?" page: characters on this device, then open ones. */
export function listChoices(
  pcs: Pc[],
  members: CampaignMember[],
  open: OpenCharacter[],
  campaignId: string | null
): CharacterChoice[] {
  const inCampaign = new Set(
    members.filter((m) => m.campaignId === campaignId).map((m) => m.pcId)
  );
  const local = pcs.filter((pc) => !campaignId || inCampaign.has(pc.id));
  const localIds = new Set(local.map((pc) => pc.id));
  const openIds = new Set(open.map((c) => c.pc_id));
  return [
    ...local.map((pc) => ({
      id: pc.id,
      name: pc.name,
      playerName: pc.playerName,
      race: pc.race,
      className: pc.className,
      level: pc.level,
      visual: pc.visual,
      hasPin: Boolean(pc.pin),
      isOpen: openIds.has(pc.id),
    })),
    ...open
      .filter((c) => !localIds.has(c.pc_id) && (!campaignId || c.campaign_id === campaignId))
      .map((c) => ({
        id: c.pc_id,
        name: c.name,
        playerName: c.player_name ?? "",
        race: c.race ?? "",
        className: c.class_name ?? "",
        level: Number(c.level) || 1,
        visual: c.visual ?? undefined,
        hasPin: c.has_pin,
        isOpen: true,
      })),
  ];
}

export async function fetchOpenCharacters(supabase: SupabaseClient): Promise<OpenCharacter[]> {
  const { data, error } = await supabase.rpc("list_open_characters");
  if (error) throw new Error(error.message);
  return (data ?? []) as OpenCharacter[];
}

/** False when the PIN is wrong or someone else took the character first. */
export async function claimCharacter(
  supabase: SupabaseClient,
  pcId: string,
  pin: string
): Promise<boolean> {
  const { data, error } = await supabase.rpc("claim_character", { p_pc_id: pcId, p_pin: pin });
  if (error) throw new Error(error.message);
  return data === true;
}

export const rollLogText = (name: string, total: number, label: string) =>
  `${name} rolled ${total}${label !== "Roll" ? ` — ${label}` : ""}`;
