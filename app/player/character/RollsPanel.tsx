"use client";

import { useMemo } from "react";
import { QuickRoll } from "../../components/QuickRoll";
import { useRecordRoll } from "../../lib/player/useRecordRoll";
import { useAppStore } from "../../lib/store/appStore";
import { usePlayerSession } from "../../lib/store/usePlayerSession";
import { Block } from "./Block";

/** Roll a d20 in or out of combat, and see the latest rolls. */
export function RollsPanel({
  pcId, pcName, localEncounterId,
}: {
  pcId: string;
  pcName: string;
  localEncounterId: string | null;
}) {
  const { state } = useAppStore();
  const { campaignId } = usePlayerSession();
  const saveRoll = useRecordRoll({ id: pcId, name: pcName }, localEncounterId, campaignId);

  // Roll history: ROLL_RECORDED events in encounters + session log auto entries.
  const rollHistory = useMemo(() => {
    const campaignEncounters = campaignId
      ? state.encounters.filter((e) => e.campaignId === campaignId)
      : state.encounters;

    const encRolls: Array<{ at: string; label: string }> = [];
    for (const enc of campaignEncounters) {
      for (const ev of enc.eventLog) {
        if (ev.t === "ROLL_RECORDED" && ev.actorId === pcId) {
          encRolls.push({
            at: ev.at,
            label: `${ev.total} — ${ev.context} (${enc.name})`,
          });
        }
      }
    }

    const logRolls: Array<{ at: string; label: string }> = state.log
      .filter(
        (e) =>
          e.source === "auto" &&
          e.text.includes(pcName) &&
          e.text.includes("rolled")
      )
      .map((e) => ({ at: e.timestamp, label: e.text }));

    return [...encRolls, ...logRolls]
      .sort((a, b) => b.at.localeCompare(a.at))
      .slice(0, 30);
  }, [state.encounters, state.log, pcId, pcName, campaignId]);

  return (
    <Block title="Rolls">
      <QuickRoll onRecord={saveRoll} />
      {rollHistory.length > 0 && (
        <ul className="mt-3 max-h-48 divide-y divide-line overflow-y-auto border-t border-line">
          {rollHistory.map((r, i) => (
            <li key={i} className="flex items-baseline justify-between gap-3 py-1.5">
              <span className="min-w-0 flex-1">{r.label}</span>
              <time dateTime={r.at} className="shrink-0 text-sm text-muted">
                {new Date(r.at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
              </time>
            </li>
          ))}
        </ul>
      )}
    </Block>
  );
}
