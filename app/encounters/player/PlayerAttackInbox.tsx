// app/encounters/player/PlayerAttackInbox.tsx
"use client";
import { useState } from "react";
import { Swords } from "lucide-react";
import { Outcome } from "../../components/AttackRoller";
import { Button, Select } from "../../components/ui";
import { resultOutcome, rollsOf, spellCastEvent } from "../../lib/engine/attacks";
import { isDefeated } from "../../lib/engine/participantHelpers";
import { useAppStore } from "../../lib/store/appStore";
import type { Encounter } from "../../lib/models/types";
import { usePlayerAttacks, type PlayerAttack } from "./usePlayerAttacks";

interface Props {
  encounter: Encounter;
  onDamage: (participantId: string, amount: number) => void;
}

/** Attacks waiting for the DM. Nothing happens to the target until the DM says so. */
export function PlayerAttackInbox({ encounter, onDamage }: Props) {
  const { attacks, error, take } = usePlayerAttacks(encounter.campaignId ?? null, encounter.id);
  if (!attacks.length && !error) return null;
  return (
    <section
      aria-label="Attacks from players"
      className="max-h-[45%] shrink-0 space-y-2 overflow-y-auto border-b border-combat-border bg-combat-active-row-bg p-2"
    >
      {error && <p role="alert" className="px-1 text-sm font-semibold text-hp-low">{error}</p>}
      {attacks.map((attack) => (
        <AttackCard key={attack.id} encounter={encounter} attack={attack} take={take} onDamage={onDamage} />
      ))}
    </section>
  );
}

function AttackCard({
  encounter, attack: { id, pcId, result }, take, onDamage,
}: Props & { attack: PlayerAttack; take: (id: string) => Promise<boolean> }) {
  const { dispatchEncounterEvent, reloadFromCloud, state } = useAppStore();
  const [targetId, setTargetId] = useState(result.targetId ?? "");
  const [isBusy, setIsBusy] = useState(false);

  const attacker = encounter.participants.find((p) => p.kind === "pc" && p.refId === pcId);
  const name = attacker?.name ?? state.pcs.find((pc) => pc.id === pcId)?.name ?? "A player";
  const target = encounter.participants.find((p) => p.id === targetId) ?? null;
  const outcome = resultOutcome(result, target?.ac ?? null);
  const damage = result.damage?.total ?? 0;
  const { spell } = result;
  const isHealing = spell?.isHealing === true;
  const half = isHealing ? 0 : Math.floor(damage / 2);
  const isMiss = outcome === "miss";

  const settle = async (dealt: number) => {
    setIsBusy(true);
    const isMine = await take(id);
    setIsBusy(false);
    if (!isMine) return;
    const cast = spellCastEvent(result, attacker?.id ?? pcId, pcId);
    if (cast) dispatchEncounterEvent(encounter.id, { ...cast, isSpentByPlayer: true });
    for (const roll of rollsOf({ ...result, targetName: target?.name ?? null })) {
      dispatchEncounterEvent(encounter.id, {
        t: "ROLL_RECORDED", actorId: attacker?.id ?? pcId, ...roll,
      });
    }
    if (dealt > 0 && target) {
      if (isHealing) dispatchEncounterEvent(encounter.id, { t: "HEAL_APPLIED", participantId: target.id, amount: dealt });
      else onDamage(target.id, dealt);
    }
    // The player spent the slot on their own sheet. Fetch it, so an older copy is not saved over it.
    if (cast?.slotLevel) void reloadFromCloud();
  };

  return (
    <article className="rounded-lg border border-combat-border bg-combat-surface p-2.5 text-combat-fg">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
        <p className="flex min-w-0 items-center gap-1.5 text-base font-bold">
          <Swords size={16} className="shrink-0 text-accent" aria-hidden />
          <span className="truncate">{name}: {result.name}</span>
        </p>
        <Select
          aria-label={`Target of ${name}'s attack`}
          value={target ? targetId : ""}
          onChange={(e) => setTargetId(e.target.value)}
          className="min-h-10 w-auto max-w-full py-1"
        >
          <option value="">No target chosen</option>
          {encounter.participants
            .filter((p) => p.id !== attacker?.id && (!isDefeated(p) || p.id === targetId))
            .map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </Select>
        {result.attack && (
          <span className="text-sm text-combat-fg-muted">
            To hit <b className="font-mono text-lg text-combat-fg">{result.attack.total}</b>{" "}
            (d20: {result.attack.d20})
          </span>
        )}
        {spell && spell.slotLevel > 0 && !result.isRepeat && (
          <span className="text-sm text-combat-fg-muted">Level {spell.slotLevel} slot</span>
        )}
        {spell?.save && (
          <span className="text-sm text-combat-fg-muted">
            Save <b className="text-base text-combat-fg">{spell.save}</b>
          </span>
        )}
        {result.damage && (
          <span className="text-sm text-combat-fg-muted">
            {isHealing ? "Healing" : "Damage"} <b className="font-mono text-lg text-combat-fg">{damage}</b>
          </span>
        )}
        <Outcome outcome={outcome} ac={target?.ac ?? null} />
        {result.mode === "manual" && <span className="text-sm text-combat-fg-muted">Own dice</span>}
      </div>
      <div className="mt-2 flex flex-wrap gap-2">
        {damage > 0 && (
          <Button
            variant={isMiss ? "outline" : "primary"}
            disabled={isBusy || !target}
            onClick={() => settle(damage)}
            className="min-h-11 disabled:opacity-40"
          >
            {isMiss ? `Apply ${damage} anyway` : `${isHealing ? "Heal" : "Apply"} ${damage}`}
          </Button>
        )}
        {half > 0 && (
          <Button variant="outline" disabled={isBusy || !target} onClick={() => settle(half)} className="min-h-11 disabled:opacity-40">
            Half ({half})
          </Button>
        )}
        <Button
          variant={isMiss || damage === 0 ? "primary" : "outline"}
          disabled={isBusy}
          onClick={() => settle(0)}
          className="min-h-11 disabled:opacity-40"
        >
          {damage === 0 && !result.attack ? "Got it" : isHealing ? "No healing" : "No damage"}
        </Button>
      </div>
    </article>
  );
}
