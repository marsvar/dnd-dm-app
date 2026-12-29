/** What an account may do. The rules live in the database (set_user_access); this mirrors them for the UI. */

export type AccountStatus = "pending" | "approved" | "blocked";
export type AdminRole = "admin" | "site_admin";

export type AccountAccess = {
  status: AccountStatus;
  /** May create campaigns. Your role inside a campaign still follows the campaign. */
  is_dm: boolean;
  admin_role: AdminRole | null;
  /** Asked for DM access and is waiting for an answer. */
  wants_dm: boolean;
};

export type ManagedUser = AccountAccess & {
  user_id: string;
  email: string | null;
  display_name: string | null;
  created_at: string;
  last_sign_in_at: string | null;
  campaigns_led: number;
};

/** Null leaves a value as it is. */
export type AccessChange = {
  p_status?: AccountStatus;
  p_is_dm?: boolean;
  p_admin_role?: AdminRole | "none";
};

/** An account with no row has not been approved. */
export const NEW_ACCOUNT: AccountAccess = {
  status: "pending",
  is_dm: false,
  admin_role: null,
  wants_dm: false,
};

/** The admin role that counts right now: a blocked admin has none. */
export const activeAdminRole = (access: AccountAccess | null): AdminRole | null =>
  access?.status === "approved" ? access.admin_role : null;

/** Waiting for an admin, either to get in or to become a DM. */
export const needsDecision = (user: AccountAccess) =>
  user.status === "pending" || (user.status === "approved" && user.wants_dm && !user.is_dm);

export const nameOfUser = (user: Pick<ManagedUser, "display_name" | "email">) =>
  user.display_name ?? user.email ?? "Unknown user";

/** Accounts an admin can bring into a campaign they lead: approved, not themselves, not in it already. */
export const getUsersToAdd = (
  users: ManagedUser[],
  viewerId: string | null,
  playerIds: string[]
): ManagedUser[] =>
  users
    .filter((u) => u.status === "approved" && u.user_id !== viewerId && !playerIds.includes(u.user_id))
    .sort((a, b) => nameOfUser(a).localeCompare(nameOfUser(b)));

export type UserPermissions = {
  approve: boolean;
  giveDm: boolean;
  declineDm: boolean;
  removeDm: boolean;
  block: boolean;
  unblock: boolean;
  setAdminRole: boolean;
};

export function getUserPermissions(
  viewerRole: AdminRole | null,
  viewerId: string | null,
  user: ManagedUser
): UserPermissions {
  const self = user.user_id === viewerId;
  const site = viewerRole === "site_admin";
  const any = viewerRole !== null && (site || !self);
  const approved = user.status === "approved";
  return {
    approve: any && user.status === "pending",
    giveDm: any && approved && !user.is_dm,
    declineDm: any && approved && !user.is_dm && user.wants_dm,
    removeDm: site && approved && user.is_dm,
    block: site && !self && user.status !== "blocked",
    unblock: site && !self && user.status === "blocked",
    setAdminRole: site && !self && approved,
  };
}
