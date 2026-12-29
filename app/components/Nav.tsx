"use client";

import Link from "next/link";
import { useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import { createPortal } from "react-dom";
import {
  BookOpen, Cloud, CloudOff, Eye, House, ListOrdered, LogOut, Menu, NotebookPen, ScrollText, Swords, UserCog,
  Users, X, type LucideIcon,
} from "lucide-react";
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

const COMBAT = "/encounters/player";

const dmLinks: { href: string; label: string; Icon: LucideIcon }[] = [
  { href: "/", label: "Overview", Icon: House },
  { href: COMBAT, label: "Combat", Icon: Swords },
  { href: "/encounters", label: "Encounters", Icon: ListOrdered },
  { href: "/pcs", label: "Party", Icon: Users },
  { href: "/bestiary", label: "Bestiary", Icon: BookOpen },
  { href: "/notes", label: "Notes", Icon: NotebookPen },
  { href: "/log", label: "Log", Icon: ScrollText },
];

const noChange = () => () => {};

/** Puts a page's own controls in the bar on top. On narrow screens they replace the app name. */
export function TopBarControls({ children }: { children: ReactNode }) {
  const slot = useSyncExternalStore(noChange, () => document.getElementById("top-bar-controls"), () => null);
  return slot && createPortal(children, slot);
}

const cloudBadgeClass =
  "flex items-center gap-1 whitespace-nowrap text-sm";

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
        <span>Not saved<span className="max-sm:sr-only">, retry</span></span>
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
      <span className="max-sm:sr-only">{status.kind === "loading" ? "Loading" : busy ? "Saving" : "Saved"}</span>
    </span>
  );
};

const plainButtonClass =
  "flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-line px-3 py-1.5 text-sm font-medium text-muted transition-colors hover:border-accent hover:text-accent";
const menuItemClass =
  "flex w-full items-center gap-2 rounded-lg px-3 py-2.5 text-base transition-colors hover:bg-surface-strong hover:text-foreground";

/** The menu on the left. `data-rail` on the element makes the layout leave room for it. */
export const railClass =
  "fixed inset-y-0 left-0 z-20 hidden w-[var(--rail-width)] flex-col gap-0.5 overflow-y-auto border-r border-line bg-surface p-1.5 lg:flex";
export const railItemClass =
  "flex w-full flex-col items-center gap-0.5 rounded-lg px-1 py-1.5 text-[0.8125rem] font-medium leading-tight transition-colors hover:bg-surface-strong hover:text-foreground";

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

  const isActivePath = (href: string) =>
    pathname === href ||
    (href !== "/" && href !== COMBAT && pathname !== COMBAT && pathname.startsWith(href + "/"));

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

  const usersLink = isAdmin && (
    <Link
      href="/admin/users"
      aria-current={isActivePath("/admin/users") ? "page" : undefined}
      className={cn(plainButtonClass, isActivePath("/admin/users") && "border-accent text-accent")}
    >
      <UserCog size={15} aria-hidden />
      Users
      {waiting > 0 && <WaitingCount count={waiting} />}
    </Link>
  );

  return (
    <>
      {isDm && (
        <nav
          data-rail
          aria-label="Main menu"
          className={railClass}
        >
          {dmLinks.map(({ href, label, Icon }) => (
            <Link
              key={href}
              href={href}
              aria-current={isActivePath(href) ? "page" : undefined}
              className={cn(railItemClass, isActivePath(href) ? "bg-accent-soft font-bold text-accent" : "text-muted")}
            >
              <Icon size={20} aria-hidden />
              {label}
            </Link>
          ))}
          <div className="mt-auto space-y-0.5 pt-2">
            <button type="button" onClick={openPlayerView} className={cn(railItemClass, "text-muted")}>
              <Eye size={20} aria-hidden />
              Player view
            </button>
            {isAdmin && (
              <Link href="/admin/users" className={cn(railItemClass, "text-muted")}>
                <UserCog size={20} aria-hidden />
                <span className="flex items-center gap-1">
                  Users
                  {waiting > 0 && <WaitingCount count={waiting} />}
                </span>
              </Link>
            )}
            <button
              type="button"
              onClick={handleSignOut}
              title={`Signed in as ${displayName}`}
              aria-label={`Sign out ${displayName}`}
              className={cn(railItemClass, "text-muted")}
            >
              <LogOut size={20} aria-hidden />
              Sign out
            </button>
          </div>
        </nav>
      )}

      <header className="group/bar sticky top-0 z-10 border-b border-line bg-surface">
        <div className="flex h-[calc(var(--bar-height)-1px)] items-center gap-3 px-3 sm:px-4">
          <div className="flex min-w-0 items-center gap-3 max-xl:group-has-[#top-bar-controls>*]/bar:hidden">
            <Link
              href={homeHref}
              className={cn(
                "whitespace-nowrap font-[family-name:var(--font-display)] text-lg text-foreground",
                // The campaign says where you are. The name of the app only fills in where there is room.
                signedIn && !isClosed && mode !== "public" && "hidden md:block",
                isDm && "xl:group-has-[#top-bar-controls>*]/bar:hidden"
              )}
            >
              Vault of Encounters
            </Link>
            {signedIn && !isClosed && mode !== "public" && (
              <CampaignSwitcher current={current} roleLabel={roleLabel} />
            )}
          </div>

          <div id="top-bar-controls" className="flex min-w-0 flex-1 items-center gap-2 xl:gap-3" />

          {!isClosed && (cloudStatus.kind !== "needs-campaign" || isDm) && (
            <CloudStatusBadge status={cloudStatus} onRetry={retryCloudSync} />
          )}

          {signedIn && !isDm && (
            <nav aria-label="Account" className="hidden items-center gap-2 lg:flex">
              {isPreview && <Link href="/" className={plainButtonClass}>Back to DM pages</Link>}
              {usersLink}
              <button
                type="button"
                onClick={handleSignOut}
                aria-label={`Sign out ${displayName}`}
                className={plainButtonClass}
              >
                <LogOut size={15} aria-hidden />
                <span className="max-w-[10rem] truncate">{displayName}</span>
              </button>
            </nav>
          )}

          {signedIn && (
            <button
              type="button"
              aria-label={open ? "Close menu" : "Open menu"}
              aria-expanded={open}
              onClick={() => setOpen((v) => !v)}
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-line text-foreground transition-colors hover:border-accent hover:text-accent lg:hidden"
            >
              {open ? <X size={18} /> : <Menu size={18} />}
            </button>
          )}
        </div>

        {open && signedIn && (
          <nav aria-label="Main menu" className="max-h-[calc(100dvh-var(--bar-height))] overflow-y-auto border-b border-line bg-surface px-3 pb-3 pt-2 max-lg:absolute max-lg:inset-x-0 max-lg:top-full lg:hidden">
            <ul className="flex flex-col gap-0.5">
              {isDm &&
                dmLinks.map(({ href, label, Icon }) => (
                  <li key={href}>
                    <Link
                      href={href}
                      onClick={() => setOpen(false)}
                      aria-current={isActivePath(href) ? "page" : undefined}
                      className={cn(menuItemClass, isActivePath(href) ? "bg-accent-soft font-bold text-accent" : "text-foreground")}
                    >
                      <Icon size={18} aria-hidden />
                      {label}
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
    </>
  );
};
