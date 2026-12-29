// app/encounters/player/CombatParticipantList.tsx
"use client";
import { useState, useCallback, useEffect, useRef } from "react";
import { Plus } from "lucide-react";
import { CombatParticipantRow } from "../../components/CombatParticipantRow";
import { Button } from "../../components/ui";
import { isDefeated } from "../../lib/engine/participantHelpers";
import { useAppStore } from "../../lib/store/appStore";
import type { DeathSaves, Encounter, EncounterParticipant } from "../../lib/models/types";
import { AddCombatantDialog } from "./AddCombatantDialog";

interface Props {
  encounter: Encounter;
  pinnedInspectorId: string | null;
  onPin: (id: string | null) => void;
}

const NUDGE_MS = 6000;

const byInitiative = (a: EncounterParticipant, b: EncounterParticipant) =>
  (b.initiative ?? -Infinity) - (a.initiative ?? -Infinity) || a.name.localeCompare(b.name);

export function CombatParticipantList({ encounter, pinnedInspectorId, onPin }: Props) {
  const { dispatchEncounterEvent, updatePc, state } = useAppStore();
  const [expandedRowId, setExpandedRowId] = useState<string | null>(null);
  const [isAddOpen, setIsAddOpen] = useState(false);
  const [nudge, setNudge] = useState<{ id: string; dc: number } | null>(null);
  const nudgeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => () => {
    if (nudgeTimer.current) clearTimeout(nudgeTimer.current);
  }, []);

  const handlePin = useCallback((id: string) => {
    onPin(pinnedInspectorId === id ? null : id);
  }, [pinnedInspectorId, onPin]);

  const handleDamage = useCallback((participantId: string, amount: number) => {
    const participant = encounter.participants.find((p) => p.id === participantId);
    dispatchEncounterEvent(encounter.id, { t: "DAMAGE_APPLIED", participantId, amount });
    if (participant?.concentrating) {
      if (nudgeTimer.current) clearTimeout(nudgeTimer.current);
      setNudge({ id: participantId, dc: Math.max(10, Math.floor(amount / 2)) });
      nudgeTimer.current = setTimeout(() => setNudge(null), NUDGE_MS);
    }
  }, [encounter.id, encounter.participants, dispatchEncounterEvent]);

  const handleHeal = useCallback((participantId: string, amount: number) => {
    dispatchEncounterEvent(encounter.id, { t: "HEAL_APPLIED", participantId, amount });
  }, [encounter.id, dispatchEncounterEvent]);

  // A PC at 0 HP stays in the initiative with death saves on the row. Defeated
  // participants move below, but can still be healed or opened.
  const sorted = [...encounter.participants].sort(byInitiative);
  const inTurnOrder = sorted.filter((p) => !isDefeated(p));
  const defeated = sorted.filter(isDefeated);

  const renderRow = (p: EncounterParticipant) => {
    const pc = p.kind === "pc" && p.refId ? state.pcs.find((x) => x.id === p.refId) : null;
    return (
      <CombatParticipantRow
        key={p.id}
        participant={p}
        isActive={p.id === encounter.activeParticipantId}
        isExpanded={expandedRowId === p.id}
        onExpand={setExpandedRowId}
        onCollapse={() => setExpandedRowId(null)}
        onPin={handlePin}
        onDamage={handleDamage}
        onHeal={handleHeal}
        onDeathSaves={(value: DeathSaves) =>
          dispatchEncounterEvent(encounter.id, {
            t: "DEATH_SAVES_SET", participantId: p.id, pcId: p.refId ?? "", value,
          })
        }
        inspiration={pc?.inspiration}
        onToggleInspiration={pc ? () => updatePc(pc.id, { inspiration: !pc.inspiration }) : undefined}
        concentrating={p.concentrating}
        onToggleConcentration={() => dispatchEncounterEvent(encounter.id, {
          t: "CONCENTRATION_SET", participantId: p.id, value: !p.concentrating,
        })}
        concentrationDc={nudge?.id === p.id ? nudge.dc : null}
      />
    );
  };

  return (
    <div
      className="flex h-full flex-col gap-1 overflow-y-auto bg-combat-surface p-2"
      onClick={() => setExpandedRowId(null)}
    >
      {inTurnOrder.map(renderRow)}

      {defeated.length > 0 && (
        <div className="mt-2 border-t border-combat-border pt-2">
          <h2 className="px-2 text-sm text-combat-fg-muted">Defeated</h2>
          <div className="opacity-70">{defeated.map(renderRow)}</div>
        </div>
      )}

      <div className="p-1" onClick={(e) => e.stopPropagation()}>
        <Button
          variant="outline"
          onClick={() => setIsAddOpen(true)}
          className="flex min-h-11 w-full items-center justify-center gap-1.5"
        >
          <Plus size={16} aria-hidden />
          Add combatant
        </Button>
        <AddCombatantDialog encounter={encounter} open={isAddOpen} onOpenChange={setIsAddOpen} />
      </div>
    </div>
  );
}
