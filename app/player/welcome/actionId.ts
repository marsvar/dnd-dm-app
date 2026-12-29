const ACTION_KEY = "invite-action";

/** Same id across retries and reloads, so a retry never creates a second character. */
export function getActionId(startNew = false): string {
  const existing = startNew ? null : sessionStorage.getItem(ACTION_KEY);
  if (existing) return existing;
  const next = crypto.randomUUID();
  sessionStorage.setItem(ACTION_KEY, next);
  return next;
}

export function clearActionId(): void {
  sessionStorage.removeItem(ACTION_KEY);
}
