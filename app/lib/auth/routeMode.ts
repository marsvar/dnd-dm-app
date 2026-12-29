/** Who a page is for. There is no global role: it follows the campaign you open. */
export type RouteMode =
  /** No account needed. */
  | "public"
  /** Signed in, but not inside a campaign. */
  | "account"
  /** Inside a campaign as a player. */
  | "player"
  /** Inside a campaign you lead. */
  | "dm";

const PUBLIC = ["/login", "/signup", "/signup/dm", "/design-system", "/player/welcome"];
const ACCOUNT = ["/start", "/campaigns", "/admin/users", "/player/onboarding", "/player/import", "/player/recover"];

export function getRouteMode(pathname: string): RouteMode {
  if (PUBLIC.includes(pathname)) return "public";
  if (ACCOUNT.includes(pathname)) return "account";
  if (pathname === "/player" || pathname.startsWith("/player/")) return "player";
  return "dm";
}
