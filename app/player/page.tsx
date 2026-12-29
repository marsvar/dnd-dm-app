"use client";

/**
 * /player — opens your character in the campaign you chose. With one character it
 * goes straight there (or to the fight, when one is running). With several you pick.
 * Without one you wait for the DM, or make your own.
 *
 * A DM who opens "Player view" gets the same page with the whole party to pick from.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { createSupabaseClient } from "../lib/supabase/client";
import { getPartyPcs, groupCampaigns, isLedCampaign } from "../lib/engine/campaignSelectors";
import type { Pc } from "../lib/models/types";
import { useAppStore } from "../lib/store/appStore";
import { isCloudPending } from "../lib/store/cloudSync";
import { usePlayerSession } from "../lib/store/usePlayerSession";
import { Button, Card, LinkButton, SectionTitle } from "../components/ui";
import { ParticipantAvatar } from "../components/ParticipantAvatar";

const WAITING_RELOAD_MS = 20_000;

async function isFighting(campaignId: string): Promise<boolean> {
  const { data } = await createSupabaseClient()
    .from("campaign_player_view")
    .select("encounter:payload->active_encounter")
    .eq("campaign_id", campaignId)
    .maybeSingle();
  return Boolean(data?.encounter);
}

export default function PlayerPage() {
  const { state, cloudStatus, reloadFromCloud } = useAppStore();
  const { campaignId, openPlayerCampaign, selectPc, hydrated } = usePlayerSession();
  const router = useRouter();
  const [needsAssignment, setNeedsAssignment] = useState(false);
  const entered = useRef<string | null>(null);

  const pending = !hydrated || isCloudPending(cloudStatus);
  const { played } = groupCampaigns(state.campaigns);
  const campaign = state.campaigns.find((c) => c.id === campaignId) ?? null;
  const pcs = campaign ? getPartyPcs(state, campaign.id) : [];
  const isPreview = campaign !== null && isLedCampaign(campaign);
  const onlyPc = !isPreview && pcs.length === 1 ? pcs[0] : null;
  const isWaiting = !pending && campaign !== null && !isPreview && pcs.length === 0;

  const enter = useCallback(
    async (pcId: string, inCampaign: string) => {
      selectPc(pcId);
      const fighting = await isFighting(inCampaign).catch(() => false);
      router.replace(fighting ? "/player/encounter" : "/player/character");
    },
    [router, selectPc]
  );

  const onlyPlayedId = played.length === 1 ? played[0].id : null;
  const openCampaignId = campaign?.id ?? null;
  const onlyPcId = onlyPc?.id ?? null;
  useEffect(() => {
    if (pending) return;
    if (!openCampaignId) {
      if (onlyPlayedId) openPlayerCampaign(onlyPlayedId);
      else router.replace("/start");
    } else if (onlyPcId && entered.current !== openCampaignId) {
      entered.current = openCampaignId;
      void enter(onlyPcId, openCampaignId);
    }
  }, [pending, openCampaignId, onlyPlayedId, onlyPcId, openPlayerCampaign, enter, router]);

  // The character shows up here on its own once the DM assigns it.
  useEffect(() => {
    if (!isWaiting) return;
    const timer = setInterval(() => void reloadFromCloud(), WAITING_RELOAD_MS);
    return () => clearInterval(timer);
  }, [isWaiting, reloadFromCloud]);

  useEffect(() => {
    let ignore = false;
    const loadRecovery = async () => {
      try {
        const res = await fetch("/api/invites/recover");
        if (!res.ok) return;
        const data = (await res.json()) as { attempts: { id: string }[] };
        if (!ignore) setNeedsAssignment(data.attempts.length > 0);
      } catch {
        // Ignore recovery fetch errors.
      }
    };
    loadRecovery();
    return () => {
      ignore = true;
    };
  }, []);

  if (pending || !campaign || onlyPc) {
    return (
      <p role="status" className="py-20 text-center text-sm text-muted">
        Opening your character…
      </p>
    );
  }

  return (
    <div className="mx-auto w-full max-w-md">
      {needsAssignment ? (
        <Card className="mb-6 border-accent/30 bg-accent/5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-sm font-semibold text-foreground">Assignment needed</p>
              <p className="text-xs text-muted">
                Finish assigning your character to unlock your player view.
              </p>
            </div>
            <Button type="button" variant="outline" onClick={() => router.push("/player/recover")}>
              Recover
            </Button>
          </div>
        </Card>
      ) : null}

      {isWaiting ? (
        <>
          <SectionTitle
            title="No character yet"
            subtitle={`Your DM can give you one in ${campaign.name}, and it opens here by itself. You can also make your own.`}
          />
          <div className="mt-6 flex flex-wrap gap-3">
            <LinkButton href="/player/onboarding">Create a character</LinkButton>
            <LinkButton href="/player/import" variant="outline">
              Import from D&amp;D Beyond
            </LinkButton>
          </div>
        </>
      ) : (
        <>
          <SectionTitle
            title={isPreview ? "Player view" : "Choose your character"}
            subtitle={
              isPreview
                ? "Pick a character to see what its player sees. Changes you make here are saved."
                : campaign.name
            }
          />
          {pcs.length === 0 ? (
            <Card className="py-10 text-center text-sm text-muted">
              No characters in this campaign yet. Add them on the Party page.
            </Card>
          ) : (
            <ul className="mt-6 flex flex-col gap-3">
              {pcs.map((pc) => (
                <li key={pc.id}>
                  <CharacterButton pc={pc} onOpen={() => void enter(pc.id, campaign.id)} />
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </div>
  );
}

function CharacterButton({ pc, onOpen }: { pc: Pc; onOpen: () => void }) {
  return (
    <button
      type="button"
      onClick={onOpen}
      className="w-full rounded-2xl text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
    >
      <Card className="flex items-center gap-4 transition-colors hover:border-accent">
        <ParticipantAvatar name={pc.name} visual={pc.visual} size="lg" />
        <div className="min-w-0 flex-1">
          <p className="truncate text-base font-semibold text-foreground">{pc.name}</p>
          <p className="truncate text-sm text-muted">
            {[pc.race, pc.className, `Level ${pc.level}`].filter(Boolean).join(" · ")}
          </p>
        </div>
      </Card>
    </button>
  );
}
