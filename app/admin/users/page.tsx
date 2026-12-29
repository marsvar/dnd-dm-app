"use client";

/** /admin/users — approve accounts, give DM access and, for site admins, manage roles. */

import { useCallback, useEffect, useState } from "react";
import { Button, Card, Input, PageShell, Pill, SectionTitle, Select } from "../../components/ui";
import {
  activeAdminRole,
  getUserPermissions,
  needsDecision,
  type AccessChange,
  type AdminRole,
  type ManagedUser,
} from "../../lib/auth/access";
import { useAccess } from "../../lib/auth/AccessProvider";
import { createSupabaseClient } from "../../lib/supabase/client";

const ADMIN_LABELS: Record<AdminRole, string> = { admin: "Admin", site_admin: "Site admin" };

const formatDate = (value: string) => new Date(value).toLocaleDateString();
const nameOf = (user: ManagedUser) => user.display_name ?? user.email ?? "Unknown user";

function UserRow({
  user,
  viewerRole,
  viewerId,
  busy,
  onChange,
}: {
  user: ManagedUser;
  viewerRole: AdminRole | null;
  viewerId: string | null;
  busy: boolean;
  onChange: (user: ManagedUser, change: AccessChange) => void;
}) {
  const can = getUserPermissions(viewerRole, viewerId, user);
  const name = nameOf(user);

  const action = (
    label: string,
    change: AccessChange,
    { primary = false, question }: { primary?: boolean; question?: string } = {}
  ) => (
    <Button
      key={label}
      variant={primary ? "primary" : "outline"}
      className="px-3 py-1.5 text-xs"
      disabled={busy}
      aria-label={`${label}: ${name}`}
      onClick={() => {
        if (!question || confirm(question)) onChange(user, change);
      }}
    >
      {label}
    </Button>
  );

  return (
    <li className="flex flex-col gap-3 rounded-xl border border-black/10 bg-surface-strong px-4 py-3 lg:flex-row lg:items-center">
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <p className="min-w-0 truncate font-medium text-foreground">{name}</p>
          {user.user_id === viewerId && <span className="text-xs text-muted">(you)</span>}
          {user.status === "pending" && <Pill label="Waiting" className="bg-surface px-2 py-0.5" />}
          {user.status === "blocked" && <Pill label="Blocked" className="bg-surface px-2 py-0.5" />}
          {user.status === "approved" && (
            <Pill label={user.is_dm ? "DM" : "Player"} tone={user.is_dm ? "accent" : "neutral"} className={user.is_dm ? "px-2 py-0.5" : "bg-surface px-2 py-0.5"} />
          )}
          {user.admin_role && (
            <Pill label={ADMIN_LABELS[user.admin_role]} className="bg-surface px-2 py-0.5 text-foreground" />
          )}
        </div>
        <p className="truncate text-sm text-muted">{user.email}</p>
        <p className="text-xs text-muted">
          {[
            `Registered ${formatDate(user.created_at)}`,
            user.last_sign_in_at ? `last sign-in ${formatDate(user.last_sign_in_at)}` : "never signed in",
            user.campaigns_led > 0 &&
              `leads ${user.campaigns_led} campaign${user.campaigns_led === 1 ? "" : "s"}`,
          ]
            .filter(Boolean)
            .join(" · ")}
        </p>
        {user.wants_dm && !user.is_dm && user.status !== "blocked" && (
          <p className="mt-1 text-sm font-medium text-accent">Asks for DM access</p>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {can.approve && [
          action("Approve as player", { p_status: "approved", p_is_dm: false }, { primary: !user.wants_dm }),
          action("Approve as DM", { p_status: "approved", p_is_dm: true }, { primary: user.wants_dm }),
        ]}
        {can.giveDm && action("Give DM access", { p_is_dm: true }, { primary: user.wants_dm })}
        {can.declineDm && action("Decline", { p_is_dm: false })}
        {can.removeDm &&
          action("Remove DM access", { p_is_dm: false }, {
            question: `Remove DM access from ${name}?\n\nThey can't create new campaigns. They keep the campaigns they already lead.`,
          })}
        {can.setAdminRole && (
          <Select
            aria-label={`Admin role for ${name}`}
            className="w-auto py-1.5 text-xs"
            value={user.admin_role ?? "none"}
            disabled={busy}
            onChange={(e) => {
              const role = e.target.value as AdminRole | "none";
              if (
                role !== "site_admin" ||
                confirm(`Make ${name} a site admin?\n\nThey can manage every account, including yours.`)
              ) {
                onChange(user, { p_admin_role: role });
              }
            }}
          >
            <option value="none">Not an admin</option>
            <option value="admin">Admin</option>
            <option value="site_admin">Site admin</option>
          </Select>
        )}
        {can.block &&
          action("Block", { p_status: "blocked" }, {
            question: `Block ${name}?\n\nThey lose access to everything until you unblock them. Nothing is deleted.`,
          })}
        {can.unblock && action("Unblock", { p_status: "approved" })}
      </div>
    </li>
  );
}

export default function UsersPage() {
  const { userId, access, loading, reload: reloadAccess } = useAccess();
  const viewerRole = activeAdminRole(access);
  const [users, setUsers] = useState<ManagedUser[] | null>(null);
  const [search, setSearch] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const { data, error: failure } = await createSupabaseClient().rpc("list_users");
    if (failure) {
      setError("Could not load the users. Check your connection.");
      return;
    }
    setError(null);
    setUsers(data as ManagedUser[]);
  }, []);

  useEffect(() => {
    if (!viewerRole) return;
    const refresh = () => void load();
    refresh();
    window.addEventListener("focus", refresh);
    return () => window.removeEventListener("focus", refresh);
  }, [viewerRole, load]);

  const change = async (user: ManagedUser, values: AccessChange) => {
    setBusyId(user.user_id);
    const { error: failure } = await createSupabaseClient().rpc("set_user_access", {
      p_user_id: user.user_id,
      ...values,
    });
    // Load first: it clears the error from an earlier attempt.
    await Promise.all([load(), reloadAccess()]);
    if (failure) {
      setError(
        failure.code === "42501"
          ? `You are not allowed to make this change to ${nameOf(user)}.`
          : `Could not change ${nameOf(user)}. Try again.`
      );
    }
    setBusyId(null);
  };

  if (!viewerRole) {
    return (
      <PageShell>
        <SectionTitle title="Users" />
        <p className="text-sm text-muted">
          {loading
            ? "Loading…"
            : access
              ? "Only admins can manage users."
              : "Could not check your account. Check your connection and reload."}
        </p>
      </PageShell>
    );
  }

  const term = search.trim().toLowerCase();
  const waiting = (users ?? []).filter(needsDecision);
  const others = (users ?? []).filter(
    (u) =>
      !needsDecision(u) &&
      (!term || `${u.display_name ?? ""} ${u.email ?? ""}`.toLowerCase().includes(term))
  );

  const list = (rows: ManagedUser[]) => (
    <ul className="space-y-2">
      {rows.map((user) => (
        <UserRow
          key={user.user_id}
          user={user}
          viewerRole={viewerRole}
          viewerId={userId}
          busy={busyId !== null}
          onChange={change}
        />
      ))}
    </ul>
  );

  return (
    <PageShell>
      <SectionTitle
        title="Users"
        subtitle={
          viewerRole === "site_admin"
            ? "Approve accounts, give DM access and choose who is an admin."
            : "Approve accounts and give DM access. A site admin can change the rest."
        }
      />

      {error && <p role="alert" className="text-sm font-medium text-accent">{error}</p>}
      {!users && !error && <p className="text-sm text-muted">Loading users…</p>}

      {users && (
        <>
          <Card className="space-y-4">
            <h3 className="text-lg font-semibold">Waiting for you</h3>
            {waiting.length > 0 ? (
              list(waiting)
            ) : (
              <p className="text-sm text-muted">Nobody is waiting. New accounts and requests for DM access show up here.</p>
            )}
          </Card>

          <Card className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h3 className="text-lg font-semibold">All other users</h3>
              <Input
                type="search"
                aria-label="Search users"
                placeholder="Name or email"
                className="max-w-xs"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
            {others.length > 0 ? (
              list(others)
            ) : (
              <p className="text-sm text-muted">{term ? "No users match your search." : "No other users."}</p>
            )}
          </Card>
        </>
      )}
    </PageShell>
  );
}
