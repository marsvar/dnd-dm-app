// app/encounters/player/CombatParticipantList.tsx
"use client";
import { useState } from "react";
import { Plus } from "lucide-react";
import { CombatParticipantRow } from "../../components/CombatParticipantRow";
import { Button } from "../../components/ui";
import { isDefeated } from "../../lib/engine/participantHelpers";
import { useAppStore } from "../../lib/store/appStore";
import type { Encounter, EncounterParticipant } from "../../lib/models/types";
import { AddCombatantDialog } from "./AddCombatantDialog";

interface Props {
  encounter: Encounter;
  selectedId: string | null;
  onSelect: (id: string) => void;
  /** A concentration check to call for, on the row of whoever took the damage. */
  nudge: { id: string; dc: number } | null;
}

const byInitiative = (a: EncounterParticipant, b: EncounterParticipant) =>
  (b.initiative ?? -Infinity) - (a.initiative ?? -Infinity) || a.name.localeCompare(b.name);

export function CombatParticipantList({ encounter, selectedId, onSelect, nudge }: Props) {
  const { dispatchEncounterEvent, state } = useAppStore();
  const [isAddOpen, setIsAddOpen] = useState(false);

  // A PC at 0 HP stays in the initiative with death saves on the row. Defeated
  // participants move below, but can still be selected and healed.
  const sorted = [...encounter.participants].sort(byInitiative);
  const inTurnOrder = sorted.filter((p) => !isDefeated(p));
  const defeated = sorted.filter(isDefeated);

  const renderRow = (p: EncounterParticipant) => {
    const isActive = p.id === encounter.activeParticipantId;
    return (
      <CombatParticipantRow
        key={p.id}
        participant={p}
        isActive={isActive}
        isSelected={p.id === selectedId}
        isTarget={p.id === selectedId && !isActive}
        onSelect={onSelect}
        onDeathSaves={(value) =>
          dispatchEncounterEvent(encounter.id, {
            t: "DEATH_SAVES_SET", participantId: p.id, pcId: p.refId ?? "", value,
          })
        }
        hasInspiration={p.kind === "pc" && Boolean(state.pcs.find((pc) => pc.id === p.refId)?.inspiration)}
        concentrationDc={nudge?.id === p.id ? nudge.dc : null}
      />
    );
  };

  return (
    <>
      <ul aria-label="Initiative order" className="space-y-0.5">{inTurnOrder.map(renderRow)}</ul>

      {defeated.length > 0 && (
        <div className="mt-1 border-t border-line pt-1">
          <h2 className="px-2 font-[family-name:var(--font-body)] text-sm font-bold tracking-normal text-muted">Defeated</h2>
          <ul className="opacity-70">{defeated.map(renderRow)}</ul>
        </div>
      )}

      <Button
        variant="outline"
        onClick={() => setIsAddOpen(true)}
        className="mt-1 min-h-10 w-full gap-1.5 border-dashed"
      >
        <Plus size={16} aria-hidden />
        Add combatant
      </Button>
      <AddCombatantDialog encounter={encounter} open={isAddOpen} onOpenChange={setIsAddOpen} />
    </>
  );
}
