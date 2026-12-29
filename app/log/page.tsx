"use client";

import { useState } from "react";
import { Button, Card, Input, PageShell } from "../components/ui";
import { useAppStore } from "../lib/store/appStore";
import { ExportMenu } from "../components/ExportMenu";
import { logToMarkdown, logToJSON, slugify } from "../lib/export/formatters";
import { downloadFile } from "../lib/export/download";

export default function LogPage() {
  const { state, addLogEntry } = useAppStore();
  const [text, setText] = useState("");

  const activeCampaignId = state.activeCampaignId;
  const campaignName =
    state.campaigns.find((c) => c.id === activeCampaignId)?.name ?? "all-campaigns";
  const visibleLog = activeCampaignId
    ? state.log.filter((l) => l.campaignId === activeCampaignId)
    : state.log;

  const handleAdd = () => {
    if (!text.trim()) {
      return;
    }
    addLogEntry({
      text: text.trim(),
      ...(activeCampaignId ? { campaignId: activeCampaignId } : {}),
    });
    setText("");
  };

  return (
    <PageShell className="space-y-4">
      <div className="flex items-center justify-between gap-4">
        <h1 className="text-2xl font-semibold">Combat log</h1>
        <ExportMenu
          disabled={!activeCampaignId}
          onMarkdown={() => {
            const date = new Date().toISOString().slice(0, 10);
            downloadFile(
              logToMarkdown(visibleLog, campaignName),
              `${slugify(campaignName)}-log-${date}.md`,
              "text/markdown"
            );
          }}
          onJSON={() => {
            const date = new Date().toISOString().slice(0, 10);
            downloadFile(
              logToJSON(visibleLog),
              `${slugify(campaignName)}-log-${date}.json`,
              "application/json"
            );
          }}
        />
      </div>

      <Card>
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            handleAdd();
          }}
        >
          <Input
            aria-label="Log entry"
            placeholder="What happened?"
            value={text}
            onChange={(event) => setText(event.target.value)}
          />
          <Button type="submit" className="shrink-0" disabled={!text.trim()}>Add entry</Button>
        </form>
        {visibleLog.length ? (
          <ul className="mt-3 divide-y divide-line border-t border-line">
            {visibleLog.map((entry) => (
              <li key={entry.id} className="flex gap-x-4 py-2 max-sm:flex-col sm:items-baseline">
                <time dateTime={entry.timestamp} className="w-40 shrink-0 text-sm text-muted">
                  {new Date(entry.timestamp).toLocaleString()}
                </time>
                <span className={entry.source === "auto" ? "text-muted" : undefined}>
                  {entry.text}
                  {entry.source === "auto" && <span className="text-sm"> (automatic)</span>}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-3 text-sm text-muted">Nothing yet. Combat and your own entries show up here.</p>
        )}
      </Card>
    </PageShell>
  );
}
