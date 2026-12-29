export type CreatePcStatus =
  | "completed"
  | "needs_assignment"
  | "conflict"
  | "invalid_context"
  | "invite_revoked"
  | "invite_reserved"
  | "context_bound";

export function isConflictStatus(status: string): boolean {
  return status === "conflict";
}

export function isRecoverableStatus(status: string): boolean {
  return status === "needs_assignment";
}

/** What to tell a player when `accept_character_invite` says no. */
export function acceptCharacterError(status: string): string {
  switch (status) {
    case "own_campaign":
      return "You lead this campaign. Send the link to the player instead.";
    case "character_taken":
      return "This character is no longer available. Ask your DM for a new link.";
    case "invite_reserved":
    case "context_bound":
      return "Someone else has already used this link. Ask your DM for a new one.";
    case "invalid_context":
      return "This page has been open too long. Open the invite link again.";
    default:
      return "This invite no longer works. Ask your DM for a new link.";
  }
}
