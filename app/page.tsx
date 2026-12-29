"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  Button, Card, Dialog, DialogClose, DialogContent, DialogTitle, EncounterStatusBadge, LinkButton, PageShell,
} from "./components/ui";
import { PartyRow } from "./components/PartyRow";
import { getOpenLedCampaign, getPartyPcs } from "./lib/engine/campaignSelectors";
import type { Encounter } from "./lib/models/types";
import { useAppStore } from "./lib/store/appStore";

const RECENT_NOTES = 5;
const rowLink =
  "block rounded-lg transition-colors hover:bg-surface-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]";

const statusOf = (e: Encounter) =>
  e.status === "completed" ? "completed" : e.isRunning ? "live" : "prep";
const ORDER = { live: 0, prep: 1, completed: 2 };

export default function Home() {
  const { state, resetState } = useAppStore();
  const [isResetOpen, setIsResetOpen] = useState(false);

  // Only what belongs to the open campaign.
  const campaignId = state.activeCampaignId;
  const campaign = getOpenLedCampaign(state);
  const encounters = useMemo(
    () =>
      state.encounters
        .filter((e) => e.campaignId === campaignId)
        .sort((a, b) => ORDER[statusOf(a)] - ORDER[statusOf(b)]),
    [state.encounters, campaignId]
  );
  const party = useMemo(() => getPartyPcs(state, campaignId), [state, campaignId]);
  const notes = useMemo(
    () =>
      state.notes
        .filter((n) => n.campaignId === campaignId)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    [state.notes, campaignId]
  );
  const running = encounters.find((e) => e.isRunning) ?? null;
  const onTurn = running?.participants.find((p) => p.id === running.activeParticipantId);

  return (
    <PageShell className="space-y-4">
      <h1 className="truncate text-2xl font-semibold">{campaign?.name ?? "Overview"}</h1>

      {running && (
        <section
          aria-label="Combat in progress"
          className="flex flex-wrap items-center gap-x-4 gap-y-3 rounded-lg border border-accent bg-accent-soft p-4"
        >
          <EncounterStatusBadge status="live" />
          <div className="min-w-0 flex-1 basis-48">
            <p className="truncate text-lg font-bold leading-tight">{running.name}</p>
            <p className="text-sm">
              Round {running.round}
              {onTurn && <>, {onTurn.name} has the turn</>}
            </p>
          </div>
          <LinkButton href={`/encounters/player?id=${running.id}`} className="max-sm:w-full">
            Resume combat
          </LinkButton>
        </section>
      )}

      <div className="grid items-start gap-4 lg:grid-cols-2">
        <Section title="Party" href="/pcs" action="Open party">
          {party.length === 0 ? (
            <Empty>No characters yet. Add or invite them on the party page.</Empty>
          ) : (
            party.map((pc) => (
              <li key={pc.id}>
                <Link href={`/pcs?id=${pc.id}`} className={rowLink}>
                  <PartyRow pc={pc} playerName={pc.playerName} />
                </Link>
              </li>
            ))
          )}
        </Section>

        <div className="space-y-4">
          <Section title="Encounters" href="/encounters/builder" action="Build encounter">
            {encounters.length === 0 ? (
              <Empty>No encounters yet. Build one before the session.</Empty>
            ) : (
              encounters.map((e) => (
                <li key={e.id}>
                  <Link href={`/encounters/player?id=${e.id}`} className={rowLink}>
                    <span className="flex min-h-14 items-center gap-3 px-2 py-1.5">
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-base font-bold leading-tight">{e.name}</span>
                        <span className="block truncate text-sm text-muted">
                          {[
                            e.location,
                            `${e.participants.length} ${e.participants.length === 1 ? "combatant" : "combatants"}`,
                          ].filter(Boolean).join(" · ")}
                        </span>
                      </span>
                      <EncounterStatusBadge status={statusOf(e)} className="shrink-0" />
                    </span>
                  </Link>
                </li>
              ))
            )}
          </Section>

          <Section title="Latest notes" href="/notes" action="Open notes">
            {notes.length === 0 ? (
              <Empty>No notes yet.</Empty>
            ) : (
              notes.slice(0, RECENT_NOTES).map((n) => (
                <li key={n.id}>
                  <Link href="/notes" className={rowLink}>
                    <span className="block px-2 py-2">
                      <span className="block truncate text-base font-bold leading-tight">{n.title}</span>
                      <span className="line-clamp-2 text-sm text-muted">{n.body}</span>
                    </span>
                  </Link>
                </li>
              ))
            )}
          </Section>
        </div>
      </div>

      <div className="flex justify-end">
        <Button variant="outline" onClick={() => setIsResetOpen(true)}>Reset all data</Button>
      </div>

      <Dialog open={isResetOpen} onOpenChange={setIsResetOpen}>
        <DialogContent maxWidth="sm">
          <DialogTitle>Reset all data?</DialogTitle>
          <p className="mt-2 text-sm text-muted">
            This will permanently delete all monsters, PCs, encounters, notes, and log entries.
            There is no undo.
          </p>
          <div className="mt-5 flex justify-end gap-2">
            <DialogClose asChild>
              <Button variant="outline">Cancel</Button>
            </DialogClose>
            <Button
              onClick={() => {
                resetState();
                setIsResetOpen(false);
              }}
              className="bg-[var(--btn-damage-bg)] text-[color:var(--btn-damage-fg)] hover:bg-[var(--btn-damage-bg)] hover:opacity-90"
            >
              Yes, reset everything
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </PageShell>
  );
}

const Section = ({
  title, href, action, children,
}: {
  title: string;
  href: string;
  action: string;
  children: React.ReactNode;
}) => (
  <Card>
    <div className="mb-2 flex items-center justify-between gap-3">
      <h2 className="text-lg font-semibold">{title}</h2>
      <LinkButton href={href} variant="outline" className="px-3 py-1.5">{action}</LinkButton>
    </div>
    <ul className="-mx-2 divide-y divide-line">{children}</ul>
  </Card>
);

const Empty = ({ children }: { children: string }) => (
  <li className="px-2 py-3 text-sm text-muted">{children}</li>
);
