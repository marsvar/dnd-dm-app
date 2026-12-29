/**
 * Decides what the debounced cloud sync may write.
 *
 * Deleting remote rows that are missing locally is only safe once this browser
 * has loaded the signed-in user's remote state. Before that, "missing locally"
 * just means "not loaded yet", and campaign deletes cascade to everything in it.
 */
export type RemoteLoad = {
  userId: string;
  status: "loading" | "ready" | "failed";
};

export type RemoteWriteMode = "skip" | "upsert-only" | "full";

/** A refetch for a user whose data is already loaded must not reopen the gate. */
export function beginRemoteLoad(prev: RemoteLoad | null, userId: string): RemoteLoad {
  if (prev?.userId === userId && prev.status === "ready") return prev;
  return { userId, status: "loading" };
}

/** Ignores results for a user who is no longer the current one. */
export function finishRemoteLoad(
  prev: RemoteLoad | null,
  userId: string,
  succeeded: boolean
): RemoteLoad | null {
  if (prev?.userId !== userId) return prev;
  if (succeeded) return { userId, status: "ready" };
  return prev.status === "ready" ? prev : { userId, status: "failed" };
}

export function getRemoteWriteMode(load: RemoteLoad | null, userId: string): RemoteWriteMode {
  if (!load || load.userId !== userId || load.status === "loading") return "skip";
  return load.status === "ready" ? "full" : "upsert-only";
}
