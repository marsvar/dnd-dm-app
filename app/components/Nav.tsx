"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Menu, X, LogOut, Eye, Cloud, CloudOff, UserCog } from "lucide-react";
import { useRouter, usePathname } from "next/navigation";
import { CampaignSwitcher } from "./CampaignSwitcher";
import { cn } from "./ui";
import { useAppStore } from "../lib/store/appStore";
import type { CloudStatus } from "../lib/store/cloudSync";
import { usePlayerSession } from "../lib/store/usePlayerSession";
import { getOpenLedCampaign, isLedCampaign } from "../lib/engine/campaignSelectors";
import { getRouteMode } from "../lib/auth/routeMode";
import { activeAdminRole } from "../lib/auth/access";
import { useAccess } from "../lib/auth/AccessProvider";
import { createSupabaseClient } from "../lib/supabase/client";

const primaryLinks = [
  { href: "/encounters", label: "Encounters" },
  { href: "/pcs", label: "Party" },
];

const secondaryLinks = [
  { href: "/bestiary", label: "Bestiary" },
  { href: "/notes", label: "Notes" },
  { href: "/log", label: "Log" },
];

const cloudBadgeClass =
  "flex items-center gap-1 whitespace-nowrap text-[0.65rem] uppercase tracking-[0.15em]";

/** Tells the DM whether the session would survive losing this device. */
const CloudStatusBadge = ({ status, onRetry }: { status: CloudStatus; onRetry: () => void }) => {
  if (status.kind === "off") return null;
  if (status.kind === "error") {
    return (
      <button
        type="button"
        onClick={onRetry}
        title={`Saved on this device only. ${status.detail}`}
        className={cn(cloudBadgeClass, "font-semibold text-[var(--diff-hard)] hover:underline")}
      >
        <CloudOff size={13} aria-hidden />
        Not saved, retry
      </button>
    );
  }
  if (status.kind === "needs-campaign") {
    return (
      <Link
        href="/campaigns"
        title="Saved on this device only. Create a campaign to save to your account."
        className={cn(cloudBadgeClass, "font-semibold text-accent hover:underline")}
      >
        <CloudOff size={13} aria-hidden />
        Add a campaign to save
      </Link>
    );
  }
  const busy = status.kind !== "saved";
  return (
    <span role="status" className={cn(cloudBadgeClass, busy ? "text-accent" : "text-muted")}>
      <Cloud size={13} aria-hidden className={busy ? "animate-pulse" : undefined} />
      {status.kind === "loading" ? "Loading" : busy ? "Saving" : "Saved"}
    </span>
  );
};

const plainButtonClass =
  "flex items-center gap-1.5 whitespace-nowrap rounded-full border border-black/10 px-3 py-1 text-sm font-medium text-muted transition-colors hover:border-accent hover:text-accent";
const menuItemClass =
  "flex w-full items-center gap-2 rounded-xl px-3 py-2.5 text-sm transition-colors hover:bg-surface-strong hover:text-foreground";

const WaitingCount = ({ count }: { count: number }) => (
  <span className="rounded-full bg-accent px-1.5 font-mono text-xs font-semibold text-[var(--on-accent)]">
    {count}
    <span className="sr-only"> waiting</span>
  </span>
);

export const Nav = () => {
  const [open, setOpen] = useState(false);
  const [displayName, setDisplayName] = useState<string | null>(null);
  const { state, cloudStatus, retryCloudSync } = useAppStore();
  const { campaignId: playerCampaignId, openPlayerCampaign, clearSession } = usePlayerSession();
  const { access, waiting } = useAccess();
  const router = useRouter();
  const pathname = usePathname();
  const mode = getRouteMode(pathname);

  const isActivePath = (href: string) => pathname === href || pathname.startsWith(href + "/");

  // Keep display name in sync with auth state changes.
  useEffect(() => {
    const supabase = createSupabaseClient();
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      setDisplayName(
        session?.user ? (session.user.user_metadata?.display_name ?? session.user.email ?? null) : null
      );
    });
    return () => subscription.unsubscribe();
  }, []);

  const signedIn = displayName !== null;
  const isClosed = access !== null && access.status !== "approved";
  const isAdmin = activeAdminRole(access) !== null;
  const isDm = signedIn && !isClosed && mode === "dm";
  const current =
    mode === "dm"
      ? getOpenLedCampaign(state)
      : mode === "player"
        ? (state.campaigns.find((c) => c.id === playerCampaignId) ?? null)
        : null;
  // A DM can look at their own campaign the way the players see it.
  const isPreview = mode === "player" && current !== null && isLedCampaign(current);
  const roleLabel = mode === "dm" ? "DM" : isPreview ? "Player view" : "Player";
  const homeHref = mode === "dm" ? "/" : mode === "player" ? "/player" : "/start";

  const openPlayerView = () => {
    if (!current) return;
    setOpen(false);
    openPlayerCampaign(current.id);
    router.push("/player");
  };

  const handleSignOut = async () => {
    setOpen(false);
    await createSupabaseClient().auth.signOut();
    clearSession();
    router.push("/login");
  };

  return (
    <header className="sticky top-0 z-10 border-b border-black/10 bg-surface/80 backdrop-blur">
      <div className="mx-auto flex w-full max-w-6xl items-center justify-between gap-4 px-6 py-4 sm:px-8">
        <div className="flex min-w-0 flex-col gap-1.5">
          <div className="flex items-center gap-3">
            <Link
              href={homeHref}
              className="whitespace-nowrap text-xl font-semibold text-foreground"
              style={{ fontFamily: "var(--font-display), serif", letterSpacing: "0.01em" }}
            >
              Vault of Encounters
            </Link>
            {!isClosed && (cloudStatus.kind !== "needs-campaign" || isDm) && (
              <CloudStatusBadge status={cloudStatus} onRetry={retryCloudSync} />
            )}
          </div>
          {signedIn && !isClosed && mode !== "public" && (
            <div className="flex min-w-0">
              <CampaignSwitcher current={current} roleLabel={roleLabel} />
            </div>
          )}
        </div>

        {/* Desktop */}
        {signedIn && (
          <nav className="hidden items-center gap-2 text-sm lg:flex">
            {isDm && (
              <>
                {primaryLinks.map((link) => (
                  <Link
                    key={link.href}
                    href={link.href}
                    aria-current={isActivePath(link.href) ? "page" : undefined}
                    className={cn(
                      "rounded-full px-3.5 py-1.5 font-semibold transition-colors",
                      isActivePath(link.href)
                        ? "bg-accent/15 text-accent ring-1 ring-accent/25"
                        : "bg-foreground/10 text-foreground hover:bg-foreground/15"
                    )}
                  >
                    {link.label}
                  </Link>
                ))}
                <span className="mx-1 h-5 w-px bg-black/10" aria-hidden />
                {secondaryLinks.map((link) => (
                  <Link
                    key={link.href}
                    href={link.href}
                    aria-current={isActivePath(link.href) ? "page" : undefined}
                    className={cn(
                      "px-2 py-1 text-xs transition-colors hover:text-accent",
                      isActivePath(link.href)
                        ? "text-accent underline underline-offset-4 decoration-accent/50"
                        : "text-muted"
                    )}
                  >
                    {link.label}
                  </Link>
                ))}
                <button type="button" onClick={openPlayerView} className={cn(plainButtonClass, "ml-1")}>
                  <Eye size={13} aria-hidden />
                  Player view
                </button>
              </>
            )}
            {isPreview && (
              <Link href="/" className={plainButtonClass}>
                Back to DM pages
              </Link>
            )}
            {isAdmin && (
              <Link
                href="/admin/users"
                aria-current={isActivePath("/admin/users") ? "page" : undefined}
                className={cn(plainButtonClass, isActivePath("/admin/users") && "border-accent text-accent")}
              >
                <UserCog size={13} aria-hidden />
                Users
                {waiting > 0 && <WaitingCount count={waiting} />}
              </Link>
            )}
            <button
              type="button"
              onClick={handleSignOut}
              aria-label={`Sign out ${displayName}`}
              className={plainButtonClass}
            >
              <LogOut size={13} aria-hidden />
              <span className="max-w-[10rem] truncate">{displayName}</span>
            </button>
          </nav>
        )}

        {/* Mobile and tablet */}
        {signedIn && (
          <button
            type="button"
            aria-label={open ? "Close menu" : "Open menu"}
            aria-expanded={open}
            onClick={() => setOpen((v) => !v)}
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-black/10 text-foreground transition-colors hover:border-accent hover:text-accent lg:hidden"
          >
            {open ? <X size={18} /> : <Menu size={18} />}
          </button>
        )}
      </div>

      {open && signedIn && (
        <nav className="border-t border-black/10 bg-surface px-6 pb-4 pt-3 lg:hidden">
          <ul className="flex flex-col gap-1">
            {isDm &&
              [...primaryLinks, ...secondaryLinks].map((link, index) => (
                <li key={link.href}>
                  <Link
                    href={link.href}
                    onClick={() => setOpen(false)}
                    aria-current={isActivePath(link.href) ? "page" : undefined}
                    className={cn(
                      menuItemClass,
                      index < primaryLinks.length && "font-semibold",
                      isActivePath(link.href)
                        ? "bg-surface-strong text-accent"
                        : index < primaryLinks.length
                          ? "text-foreground"
                          : "text-muted"
                    )}
                  >
                    {link.label}
                  </Link>
                </li>
              ))}
            {isDm && (
              <li>
                <button type="button" onClick={openPlayerView} className={cn(menuItemClass, "text-muted")}>
                  <Eye size={15} aria-hidden />
                  Player view
                </button>
              </li>
            )}
            {isPreview && (
              <li>
                <Link href="/" onClick={() => setOpen(false)} className={cn(menuItemClass, "text-foreground")}>
                  Back to DM pages
                </Link>
              </li>
            )}
            {isAdmin && (
              <li>
                <Link
                  href="/admin/users"
                  onClick={() => setOpen(false)}
                  aria-current={isActivePath("/admin/users") ? "page" : undefined}
                  className={cn(menuItemClass, isActivePath("/admin/users") ? "bg-surface-strong text-accent" : "text-muted")}
                >
                  <UserCog size={15} aria-hidden />
                  Users
                  {waiting > 0 && <WaitingCount count={waiting} />}
                </Link>
              </li>
            )}
            <li>
              <button type="button" onClick={handleSignOut} className={cn(menuItemClass, "text-muted")}>
                <LogOut size={15} aria-hidden />
                <span className="truncate">Sign out {displayName}</span>
              </button>
            </li>
          </ul>
        </nav>
      )}
    </header>
  );
};
