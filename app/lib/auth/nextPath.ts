/** Where to go after sign-in. Only same-site paths are allowed, never another origin. */
export function safeNextPath(next: string | null | undefined): string | null {
  // "//host" and "/\\host" are resolved as other origins by browsers.
  if (!next || !next.startsWith("/") || /^\/[/\\]/.test(next)) return null;
  const base = "http://localhost";
  try {
    const url = new URL(next, base);
    return url.origin === base ? `${url.pathname}${url.search}${url.hash}` : null;
  } catch {
    return null;
  }
}

/** Adds a ?next= target to an auth page link, keeping the link plain when there is none. */
export function withNext(path: string, next: string | null | undefined): string {
  const safe = safeNextPath(next);
  return safe ? `${path}?next=${encodeURIComponent(safe)}` : path;
}
