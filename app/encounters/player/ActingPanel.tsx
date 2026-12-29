// app/encounters/player/ActingPanel.tsx
"use client";
import { attackFromWeapon, splitMonsterActions } from "../../lib/engine/attacks";
import { isDefeated } from "../../lib/engine/participantHelpers";
import { useAppStore } from "../../lib/store/appStore";
import type { Encounter, EncounterParticipant } from "../../lib/models/types";
import { AttackPanel } from "./AttackPanel";
import { AbilityGrid, CombatantFacts, CombatantHeading, sourceOf } from "./CombatantFacts";

interface Props {
  encounter: Encounter;
  participant: EncounterParticipant | null;
  target: EncounterParticipant | null;
  onDamage: (participantId: string, amount: number) => string | null;
}

/** Whoever has the turn: attacks first, then what else they can do. */
export function ActingPanel({ encounter, participant: p, target, onDamage }: Props) {
  const { state } = useAppStore();
  if (!p) return <p className="text-base text-muted">Press Next turn to begin.</p>;

  const source = sourceOf(p, state.pcs, state.monsters);
  const actions = splitMonsterActions(source.monster?.actions ?? []);
  const attacks = source.pc ? source.pc.weapons.map(attackFromWeapon) : actions.attacks;

  return (
    <div className="space-y-2.5">
      <div className="max-xl:hidden">
        <CombatantHeading participant={p} source={source}>
          <span className="shrink-0 rounded-md bg-accent px-2 py-0.5 text-sm font-bold text-[color:var(--on-accent)]">Turn</span>
        </CombatantHeading>
      </div>
      {isDefeated(p) ? (
        <p className="text-base text-muted">{p.name} is defeated.</p>
      ) : (
        <AttackPanel key={p.id} encounter={encounter} attacker={p} attacks={attacks} pc={source.pc} target={target} onDamage={onDamage} />
      )}
      <CombatantFacts source={source} otherActions={actions.other} hasSpellList />
      {p.notes && <p className="whitespace-pre-wrap text-base leading-snug"><b>Notes</b> {p.notes}</p>}
      <AbilityGrid source={source} />
    </div>
  );
}
