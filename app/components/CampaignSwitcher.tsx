"use client";

/** The open campaign with your role in it, and a two-group menu to change campaign. */

import { useState } from "react";
import Link from "next/link";
import { Check, ChevronDown } from "lucide-react";
import { groupCampaigns } from "../lib/engine/campaignSelectors";
import type { Campaign } from "../lib/models/types";
import { useAppStore } from "../lib/store/appStore";
import { useOpenCampaign } from "../lib/store/useOpenCampaign";
import { Pill, Popover, PopoverContent, PopoverTrigger } from "./ui";

export function CampaignSwitcher({
  current,
  roleLabel,
}: {
  current: Campaign | null;
  roleLabel: string | null;
}) {
  const [open, setOpen] = useState(false);
  const { state } = useAppStore();
  const openCampaign = useOpenCampaign();
  const { led, played } = groupCampaigns(state.campaigns);

  const group = (title: string, campaigns: Campaign[]) =>
    campaigns.length > 0 && (
      <div>
        <p className="px-2 pb-1 text-xs text-muted">{title}</p>
        <ul>
          {campaigns.map((campaign) => (
            <li key={campaign.id}>
              <button
                type="button"
                aria-current={campaign.id === current?.id ? "true" : undefined}
                onClick={() => {
                  setOpen(false);
                  openCampaign(campaign);
                }}
                className="flex w-full items-center gap-2 rounded-xl px-2 py-2.5 text-left text-sm font-medium text-foreground transition-colors hover:bg-surface-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
              >
                <span className="min-w-0 flex-1 truncate">{campaign.name}</span>
                {campaign.id === current?.id && <Check size={14} className="text-accent" aria-hidden />}
              </button>
            </li>
          ))}
        </ul>
      </div>
    );

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={
            current ? `${current.name}, ${roleLabel}. Change campaign` : "Choose campaign"
          }
          className="flex min-w-0 max-w-full items-center gap-2 rounded-full border border-black/10 py-1 pl-3 pr-2 text-sm font-medium text-foreground transition-colors hover:border-accent"
        >
          <span className="min-w-0 truncate sm:max-w-[12rem]">{current?.name ?? "Choose campaign"}</span>
          {current && roleLabel && (
            <Pill
              label={roleLabel}
              tone={roleLabel === "DM" ? "accent" : "neutral"}
              className="shrink-0 whitespace-nowrap px-2 py-0.5"
            />
          )}
          <ChevronDown size={14} className="shrink-0 text-muted" aria-hidden />
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-72 space-y-3 p-2">
        {group("Campaigns you lead", led)}
        {group("Campaigns you play in", played)}
        <Link
          href="/campaigns"
          onClick={() => setOpen(false)}
          className="block rounded-xl border-t border-black/10 px-2 py-2.5 text-sm text-muted transition-colors hover:text-accent"
        >
          All campaigns
        </Link>
      </PopoverContent>
    </Popover>
  );
}
