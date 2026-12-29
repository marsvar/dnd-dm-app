"use client";

import { useState } from "react";
import { UserPlus } from "lucide-react";
import { Button, Input } from "./ui";

/** Creates and copies an invite link. With a character, the link hands over that one. */
export function InviteLink({
  campaignId,
  pcId,
  label,
  className,
}: {
  campaignId: string;
  pcId?: string;
  label: string;
  className?: string;
}) {
  const [inviteUrl, setInviteUrl] = useState<string | null>(null);
  const [status, setStatus] = useState<"idle" | "creating" | "copied">("idle");
  const [error, setError] = useState<string | null>(null);

  const copy = async (url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      setStatus("copied");
    } catch {
      // Clipboard can be blocked; the link stays visible for manual copy.
      setStatus("idle");
    }
  };

  const createInvite = async () => {
    setStatus("creating");
    setError(null);
    setInviteUrl(null);
    try {
      const res = await fetch("/api/invites/create", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ campaignId, role: "player", pcId }),
      });
      if (!res.ok) {
        throw new Error(
          res.status === 403 || res.status === 404
            ? "This isn't saved to the cloud yet. Wait a moment and try again."
            : "Could not create the invite link. Try again."
        );
      }
      const data = (await res.json()) as { inviteUrl: string };
      setInviteUrl(data.inviteUrl);
      await copy(data.inviteUrl);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create the invite link.");
      setStatus("idle");
    }
  };

  return (
    <>
      <Button
        variant="outline"
        className={className}
        onClick={createInvite}
        disabled={status === "creating"}
      >
        <UserPlus size={14} aria-hidden />
        <span className="ml-1.5">{status === "creating" ? "Creating…" : label}</span>
      </Button>
      {inviteUrl && (
        <div className="basis-full space-y-1">
          <div className="flex items-center gap-2">
            <Input readOnly value={inviteUrl} aria-label="Invite link" onFocus={(e) => e.target.select()} />
            <Button onClick={() => copy(inviteUrl)}>{status === "copied" ? "Copied" : "Copy"}</Button>
          </div>
          <p className="text-xs text-muted">Works for one player, for 7 days.</p>
        </div>
      )}
      {error && <p role="alert" className="basis-full text-sm text-accent">{error}</p>}
    </>
  );
}
