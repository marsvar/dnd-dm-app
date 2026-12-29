"use client";

/**
 * PlayerShell — mobile-first wrapper for the /player/* area.
 * Provides a bottom-tab navigation (Character · Encounter · Party) and
 * redirects to /player when the selected character is not yours.
 */

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { ReactNode, useEffect, useMemo } from "react";
import { User, Swords, Users } from "lucide-react";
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
  wide = false,
  realtimeStatus,
}: {
  children: ReactNode;
  /** Expand max-width to 5xl for desktop sheet mode (character page). */
  wide?: boolean;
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
    if (realtimeStatus === "loading") return "Connecting to live updates...";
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
    <div className="flex min-h-[calc(100dvh-var(--bar-height))] flex-col">
      {/* Scrollable content area — padded so it clears the tab bar */}
      <main className={cn("mx-auto w-full flex-1 px-4 pb-24 pt-6", wide ? "max-w-5xl" : "max-w-2xl")}>
        {children}
      </main>

      {statusLabel ? (
        <div className="fixed bottom-16 left-0 right-0 z-30 flex justify-center px-4" role="status" aria-live="polite">
          <span className="rounded-full border border-black/10 bg-muted/90 px-3 py-1 text-[11px] font-semibold text-foreground shadow-sm">
            {statusLabel}
          </span>
        </div>
      ) : null}

      {/* Fixed bottom tab bar */}
      <nav className="fixed bottom-0 left-0 right-0 z-20 border-t border-black/10 bg-surface/95 backdrop-blur">
        <ul className="mx-auto flex max-w-2xl">
          {tabs.map(({ href, label, Icon }) => {
            const active = pathname === href;
            return (
              <li key={href} className="flex-1">
                <Link
                  href={href}
                  className={cn(
                    "flex flex-col items-center gap-0.5 py-3 text-xs font-medium transition-colors",
                    active ? "text-accent" : "text-muted hover:text-foreground"
                  )}
                  aria-current={active ? "page" : undefined}
                >
                  <Icon size={20} strokeWidth={active ? 2.5 : 1.8} />
                  <span>{label}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    </div>
  );
}
