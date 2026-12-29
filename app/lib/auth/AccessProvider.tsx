"use client";

/** The signed-in account's status, DM access and admin role. The database enforces them. */

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { createSupabaseClient } from "../supabase/client";
import {
  NEW_ACCOUNT,
  activeAdminRole,
  needsDecision,
  type AccountAccess,
  type ManagedUser,
} from "./access";

type AccessContextValue = {
  userId: string | null;
  /**
   * Null while loading, when signed out, and when it could not be read. Do not lock
   * anyone out on null: a DM must be able to run combat without a connection.
   */
  access: AccountAccess | null;
  loading: boolean;
  /** Accounts waiting for this admin. */
  waiting: number;
  reload: () => Promise<void>;
};

const AccessContext = createContext<AccessContextValue>({
  userId: null,
  access: null,
  loading: false,
  waiting: 0,
  reload: async () => {},
});

export const useAccess = () => useContext(AccessContext);

type Loaded = { userId: string; access: AccountAccess | null; waiting: number };

export function AccessProvider({ children }: { children: ReactNode }) {
  const [userId, setUserId] = useState<string | null>(null);
  const [loaded, setLoaded] = useState<Loaded | null>(null);

  useEffect(() => {
    const {
      data: { subscription },
    } = createSupabaseClient().auth.onAuthStateChange((_event, session) => {
      setUserId(session?.user.id ?? null);
    });
    return () => subscription.unsubscribe();
  }, []);

  const reload = useCallback(async () => {
    if (!userId) return;
    const supabase = createSupabaseClient();
    const { data, error } = await supabase
      .from("user_access")
      .select("status, is_dm, admin_role, wants_dm")
      .eq("user_id", userId)
      .maybeSingle<AccountAccess>();
    if (error) {
      // Keep what we knew: a lost connection changes nothing about the account.
      setLoaded((prev) => (prev?.userId === userId ? prev : { userId, access: null, waiting: 0 }));
      return;
    }
    const access = data ?? NEW_ACCOUNT;
    let waiting = 0;
    if (activeAdminRole(access)) {
      const { data: users } = await supabase.rpc("list_users");
      waiting = ((users ?? []) as ManagedUser[]).filter(needsDecision).length;
    }
    setLoaded({ userId, access, waiting });
  }, [userId]);

  // An admin decides from another device, so look again when the user comes back.
  useEffect(() => {
    const refresh = () => void reload();
    refresh();
    window.addEventListener("focus", refresh);
    return () => window.removeEventListener("focus", refresh);
  }, [reload]);

  const value = useMemo(() => {
    const current = loaded?.userId === userId ? loaded : null;
    return {
      userId,
      access: current?.access ?? null,
      loading: userId !== null && current === null,
      waiting: current?.waiting ?? 0,
      reload,
    };
  }, [userId, loaded, reload]);

  return <AccessContext.Provider value={value}>{children}</AccessContext.Provider>;
}
