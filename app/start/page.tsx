"use client";

/** /start — after sign-in. Goes straight into the only campaign, or to the list. */

import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { useAppStore } from "../lib/store/appStore";
import { isCloudPending } from "../lib/store/cloudSync";
import { useOpenCampaign } from "../lib/store/useOpenCampaign";

export default function StartPage() {
  const { state, cloudStatus } = useAppStore();
  const openCampaign = useOpenCampaign();
  const router = useRouter();
  const done = useRef(false);
  const pending = isCloudPending(cloudStatus);

  useEffect(() => {
    if (pending || done.current) return;
    done.current = true;
    if (state.campaigns.length === 1) openCampaign(state.campaigns[0], "replace");
    else router.replace("/campaigns");
  }, [pending, state.campaigns, openCampaign, router]);

  return (
    <p role="status" className="py-20 text-center text-sm text-muted">
      Loading your campaigns…
    </p>
  );
}
