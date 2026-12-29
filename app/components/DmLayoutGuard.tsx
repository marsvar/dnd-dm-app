"use client";

/**
 * DmLayoutGuard — keeps signed-out and unapproved users out, and shows the DM pages only while a
 * campaign you lead is open. What each user may read is enforced in the database.
 */

import { useEffect, useState, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";
import { getRouteMode } from "../lib/auth/routeMode";
import { getOpenLedCampaign } from "../lib/engine/campaignSelectors";
import { useAppStore } from "../lib/store/appStore";
import { isCloudPending } from "../lib/store/cloudSync";
import { createSupabaseClient } from "../lib/supabase/client";
import { useAccess } from "../lib/auth/AccessProvider";
import { AccountClosed } from "./AccountClosed";

export function DmLayoutGuard({ children }: { children: ReactNode }) {
  const { state, cloudStatus } = useAppStore();
  const { access } = useAccess();
  const router = useRouter();
  const mode = getRouteMode(usePathname());
  const [isAuthenticated, setIsAuthenticated] = useState<boolean | null>(null);

  // Subscribe to auth state changes (fires immediately with current session).
  useEffect(() => {
    const supabase = createSupabaseClient();
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      setIsAuthenticated(!!session?.user);
    });
    return () => subscription.unsubscribe();
  }, []);

  const needsCampaign = mode === "dm" && !getOpenLedCampaign(state);
  const isClosed = access !== null && access.status !== "approved";
  const pending = isCloudPending(cloudStatus);

  useEffect(() => {
    if (mode === "public" || isAuthenticated === null) return;
    if (!isAuthenticated) router.replace("/login");
    else if (needsCampaign && !pending && !isClosed) router.replace("/start");
  }, [mode, isAuthenticated, needsCampaign, pending, isClosed, router]);

  if (mode === "public") return <>{children}</>;
  if (!isAuthenticated) return null;
  if (isClosed) return <AccountClosed access={access} />;
  if (needsCampaign) return null;
  return <>{children}</>;
}
