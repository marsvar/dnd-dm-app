"use client";

import { useState } from "react";
import type { CampaignPlayer } from "../lib/player/useCampaignPlayers";
import type { Pc } from "../lib/models/types";
import { InviteLink } from "./InviteLink";
import { Select } from "./ui";

/** Who plays this character. Changing it takes effect at once. */
export function CharacterPlayer({
  pc,
  campaignId,
  players,
  others,
  player,
  onAssign,
}: {
  pc: Pc;
  campaignId: string;
  players: CampaignPlayer[] | null;
  /** Accounts outside the campaign. Choosing one also adds them to it. */
  others: CampaignPlayer[];
  player: CampaignPlayer | null;
  onAssign: (pcId: string, userId: string | null) => Promise<void>;
}) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const id = `player-${pc.id}`;

  if (pc.persistToCloud === false) {
    return (
      <p className="text-xs text-muted">Saved on this device only, so no player can have this character.</p>
    );
  }

  const change = async (userId: string | null) => {
    setSaving(true);
    setError(null);
    try {
      await onAssign(pc.id, userId);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not change the player. Try again.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="flex flex-wrap items-center gap-2">
      <label htmlFor={id} className="text-xs text-muted">
        Played by
      </label>
      <Select
        id={id}
        className="w-auto min-w-[9rem] max-w-[16rem] py-1.5"
        value={player?.user_id ?? ""}
        disabled={!players || saving}
        onChange={(e) => void change(e.target.value || null)}
      >
        <option value="">{players ? "No player" : "Loading…"}</option>
        {players?.map((p) => (
          <option key={p.user_id} value={p.user_id}>
            {p.display_name}
          </option>
        ))}
        {others.length > 0 && (
          <optgroup label="Not in this campaign yet">
            {others.map((p) => (
              <option key={p.user_id} value={p.user_id}>
                {p.display_name}
              </option>
            ))}
          </optgroup>
        )}
      </Select>
      {players && !player && (
        <InviteLink
          campaignId={campaignId}
          pcId={pc.id}
          label="Invite player"
          className="px-3 py-1.5 text-xs"
        />
      )}
      {players?.length === 0 && others.length === 0 && (
        <p className="basis-full text-xs text-muted">
          No players in this campaign yet. Invite one with a link, and they show up here.
        </p>
      )}
      {error && <p role="alert" className="basis-full text-sm text-accent">{error}</p>}
    </div>
  );
}
