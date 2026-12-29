"use client";

/**
 * PlayerShell — the player's menu: at the bottom on a phone, on the left on a wide
 * screen, like the DM's. Also redirects to /player when the selected character is not yours.
 */

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { ReactNode, useEffect, useMemo } from "react";
import { User, Swords, Users } from "lucide-react";
import { railClass, railItemClass } from "./Nav";
import { cn } from "./ui";
import { useAppStore } from "../lib/store/appStore";
import { isCloudPending } from "../lib/store/cloudSync";
import { getPartyPcs } from "../lib/engine/campaignSelectors";
import { usePlayerSession } from "../lib/store/usePlayerSession";
import type { PlayerViewStatus } from "../lib/player/useCampaignPlayerView";

const tabs = [
  { href: "/player/character", label: "Character", Icon: User },
  { href: "/player/encounter", label: "Encounter", Icon: Swords },
  { href: "/player/party", label: "Party", Icon: Users },
];

export function PlayerShell({
  children,
  realtimeStatus,
}: {
  children: ReactNode;
  realtimeStatus?: PlayerViewStatus | null;
}) {
  const { selectedPcId, campaignId, hydrated } = usePlayerSession();
  const { state, cloudStatus } = useAppStore();
  // The DM can give the character to someone else at any time.
  const hasCharacter = getPartyPcs(state, campaignId).some((pc) => pc.id === selectedPcId);
  const pending = isCloudPending(cloudStatus);
  const router = useRouter();
  const pathname = usePathname();
  const statusLabel = useMemo(() => {
    if (!realtimeStatus || realtimeStatus === "live") return null;
    if (realtimeStatus === "loading") return "Connecting to live updates";
    if (realtimeStatus === "stale") return "May be outdated";
    if (realtimeStatus === "paused") return "Live updates paused";
    return null;
  }, [realtimeStatus]);

  // Wait for localStorage and the first cloud load, or a character that was just
  // assigned would look missing.
  useEffect(() => {
    if (hydrated && !pending && !hasCharacter) router.replace("/player");
  }, [hydrated, pending, hasCharacter, router]);

  if (!hydrated || !hasCharacter) return null;

  return (
    <div className="max-lg:pb-24">
      {children}

      {statusLabel && (
        <p
          role="status"
          className="fixed bottom-4 right-6 z-30 rounded-lg bg-hp-mid-bg px-3 py-1 text-sm font-semibold text-hp-mid max-lg:hidden"
        >
          {statusLabel}
        </p>
      )}

      <nav data-rail aria-label="Player menu" className={railClass}>
        {tabs.map(({ href, label, Icon }) => (
          <Link
            key={href}
            href={href}
            aria-current={pathname === href ? "page" : undefined}
            className={cn(railItemClass, pathname === href ? "bg-accent-soft font-bold text-accent" : "text-muted")}
          >
            <Icon size={20} aria-hidden />
            {label}
          </Link>
        ))}
      </nav>

      <nav aria-label="Player menu" className="fixed inset-x-0 bottom-0 z-20 flex flex-wrap border-t border-line bg-surface pb-[env(safe-area-inset-bottom)] lg:hidden">
        {statusLabel && (
          <p role="status" className="w-full bg-hp-mid-bg py-0.5 text-center text-sm font-semibold text-hp-mid">
            {statusLabel}
          </p>
        )}
        {tabs.map(({ href, label, Icon }) => (
          <Link
            key={href}
            href={href}
            aria-current={pathname === href ? "page" : undefined}
            className={cn(
              "flex flex-1 flex-col items-center gap-0.5 py-2 text-sm font-medium",
              pathname === href ? "font-bold text-accent" : "text-muted"
            )}
          >
            <Icon size={20} aria-hidden />
            {label}
          </Link>
        ))}
      </nav>
    </div>
  );
}
