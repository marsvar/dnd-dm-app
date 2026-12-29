import { getRouteMode } from "../auth/routeMode.ts";

/** The pill leads the DM back to combat, so it hides there and outside the DM pages. */
export function shouldShowCombatActivePill(pathname: string, hasRunning: boolean): boolean {
  return hasRunning && getRouteMode(pathname) === "dm" && pathname !== "/encounters/player";
}
