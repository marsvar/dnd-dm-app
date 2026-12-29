"use client";

import { useState } from "react";
import { Hourglass, Lock } from "lucide-react";
import type { AccountAccess } from "../lib/auth/access";
import { useAccess } from "../lib/auth/AccessProvider";
import { Button, Card, PageShell, SectionTitle } from "./ui";

/** Shown instead of the app until an admin approves the account, or after it is blocked. */
export function AccountClosed({ access }: { access: AccountAccess }) {
  const { reload } = useAccess();
  const [checking, setChecking] = useState(false);

  if (access.status === "blocked") {
    return (
      <PageShell>
        <SectionTitle title="Account blocked" />
        <Card className="flex max-w-2xl items-start gap-4">
          <Lock size={22} className="mt-0.5 shrink-0 text-accent" aria-hidden />
          <p className="text-sm text-muted">
            An admin has blocked this account. Contact them if you think it is a mistake. Nothing has been deleted.
          </p>
        </Card>
      </PageShell>
    );
  }

  const checkAgain = async () => {
    setChecking(true);
    await reload();
    setChecking(false);
  };

  return (
    <PageShell>
      <SectionTitle title="Waiting for approval" />
      <Card className="flex max-w-2xl items-start gap-4">
        <Hourglass size={22} className="mt-0.5 shrink-0 text-accent" aria-hidden />
        <div className="space-y-4">
          <div className="space-y-2 text-sm text-muted">
            <p>
              Your account is ready.{" "}
              {access.wants_dm
                ? "An admin must approve it before you can create campaigns."
                : "An admin must approve it before you can use the app."}
            </p>
            <p>Did a DM send you an invite link? Open it now, and you get in as a player right away.</p>
          </div>
          <Button onClick={checkAgain} disabled={checking}>
            {checking ? "Checking…" : "Check again"}
          </Button>
        </div>
      </Card>
    </PageShell>
  );
}
