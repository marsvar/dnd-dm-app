import { getRouteMode } from "../auth/routeMode.ts";

/** The pill leads the DM back to combat, so it hides there, on the overview (which has its
    own button) and outside the DM pages. */
export function shouldShowCombatActivePill(pathname: string, hasRunning: boolean): boolean {
  return hasRunning && getRouteMode(pathname) === "dm" && !["/", "/encounters/player"].includes(pathname);
}
