"use client";

import { useCallback } from "react";
import { useRouter } from "next/navigation";
import { isLedCampaign } from "../engine/campaignSelectors";
import type { Campaign } from "../models/types";
import { useAppStore } from "./appStore";
import { usePlayerSession } from "./usePlayerSession";

/** Opens a campaign in the role you have there. */
export function useOpenCampaign() {
  const { setActiveCampaign } = useAppStore();
  const { openPlayerCampaign } = usePlayerSession();
  const router = useRouter();

  return useCallback(
    (campaign: Campaign, navigate: "push" | "replace" = "push") => {
      if (isLedCampaign(campaign)) {
        setActiveCampaign(campaign.id);
        router[navigate]("/");
      } else {
        openPlayerCampaign(campaign.id);
        router[navigate]("/player");
      }
    },
    [router, setActiveCampaign, openPlayerCampaign]
  );
}
