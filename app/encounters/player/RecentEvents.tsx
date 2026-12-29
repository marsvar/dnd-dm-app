// app/encounters/player/RecentEvents.tsx
"use client";
import { useMemo } from "react";
import { ExportMenu } from "../../components/ExportMenu";
import { recentCombatLog } from "../../lib/engine/combatLog";
import { downloadFile } from "../../lib/export/download";
import { encounterToJSON, encounterToMarkdown, slugify } from "../../lib/export/formatters";
import { useAppStore } from "../../lib/store/appStore";
import type { Encounter } from "../../lib/models/types";

/** Answers "what just happened?" without leaving the fight. */
export function RecentEvents({ encounter }: { encounter: Encounter }) {
  const { state } = useAppStore();
  const lines = useMemo(() => recentCombatLog(encounter, 20), [encounter]);

  const exportAs = (format: "md" | "json") => {
    const logEntries = state.log.filter((l) => l.encounterId === encounter.id);
    const date = new Date().toISOString().slice(0, 10);
    downloadFile(
      format === "md" ? encounterToMarkdown(encounter, logEntries) : encounterToJSON(encounter, logEntries),
      `${slugify(encounter.name)}-${date}.${format}`,
      format === "md" ? "text/markdown" : "application/json"
    );
  };

  return (
    <section className="mt-2 border-t border-line px-2 pt-1.5">
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-[family-name:var(--font-body)] text-sm font-bold tracking-normal text-muted">What just happened</h2>
        <ExportMenu onMarkdown={() => exportAs("md")} onJSON={() => exportAs("json")} className="px-2.5 py-1" />
      </div>
      <ol className="mt-0.5">
        {lines.length === 0 && <li className="py-0.5 text-sm text-muted">Nothing yet.</li>}
        {lines.map((line) => (
          <li key={line.id} className="flex gap-2.5 py-0.5 text-sm">
            <span className="shrink-0 text-muted">Round {line.round}</span>
            <span className="min-w-0">{line.text}</span>
          </li>
        ))}
      </ol>
    </section>
  );
}
