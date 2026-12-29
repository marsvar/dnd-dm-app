"use client";

/**
 * Pick an attack, then let the app roll it or enter what your own dice show.
 * The result always shows in the same place under the attacks, so nothing jumps.
 * On the DM's combat screen it is judged against the target's AC and the damage can be
 * applied. Players choose a target too, but never see its AC or hit points.
 *
 * For a spellcaster the spells take turns with the weapons in the same place. A slot is
 * used when a spell is cast. More rolls of the same cast, such as the next ray, are free.
 */

import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Dices, X } from "lucide-react";
import {
  attackFormula, attackOutcome, damageDiceFor, damageTotal, diceRange, formatDamage, formatDice, hasRoll,
  keptD20, neededToHit, rollDice,
  type Attack, type AttackOutcome, type AttackResult, type RolledDie, type RollStyle,
} from "../lib/engine/attacks";
import { formatMod } from "../lib/engine/pcEngine";
import { castableSpells, prefersSpells } from "../lib/engine/spells";
import type { Pc, SpellSlot } from "../lib/models/types";
import { useStoredValue } from "../lib/store/useStoredValue";
import { DiceRoll } from "./DiceRoll";
import { Button, FieldLabel, Input, Select, cn } from "./ui";

export type AttackTarget = {
  id: string;
  name: string;
  /** Null when the reader may not know it. Then only a natural 1 or 20 is judged. */
  ac: number | null;
  /** What this reader may see of the target: AC and HP for the DM, a rough state for players. */
  detail: string;
  isDown: boolean;
};

type DiceMode = "app" | "own";

type AppRoll = {
  key: number;
  attack: Attack;
  style: RollStyle;
  d20s: number[];
  damageDice: RolledDie[];
};

type OnDamage = (targetId: string, amount: number) => string | null;
type IsApplied = (eventId: string) => boolean;
type Applied = { eventId: string | null; targetId: string; text: string };

interface Props {
  /** Weapons, or what a monster's stat block lists. */
  attacks: Attack[];
  /** The attacker's sheet. Its spells are listed beside the attacks. */
  caster?: Pc | null;
  /** The attacker, who is healed when no target is chosen. */
  self?: AttackTarget | null;
  /** Called once for each finished attack, before any damage is applied. */
  onAttack: (result: AttackResult) => void;
  /** Saves an attack without applying it. Players send it to the DM. */
  saveLabel?: string;
  /** Lets the reader choose a target from a menu. Leave out when `target` is given. */
  targets?: AttackTarget[];
  /** The target chosen elsewhere: on the DM's screen, the one selected in the list. */
  target?: AttackTarget | null;
  /** For the DM's screen: keeps room for the result before the first roll, and packs tighter on a phone. */
  isSteady?: boolean;
  /** Only the DM applies damage. Returns the id of the damage event. */
  onDamage?: OnDamage;
  onHeal?: OnDamage;
  /** False once the damage event is undone, so the damage can be applied again. */
  isApplied?: IsApplied;
  /** Shown on attacks the DM typed in. */
  onRemove?: (attackId: string) => void;
  removableIds?: string[];
}

export function useDiceMode() {
  return useStoredValue<DiceMode>("dnd_dm_app_dice_mode", "app");
}

export function AttackRoller({
  attacks, caster, self, onAttack, saveLabel = "Save roll", targets, target: givenTarget, isSteady = false,
  onDamage, onHeal, isApplied, onRemove, removableIds = [],
}: Props) {
  const [mode, setMode] = useDiceMode();
  const [style, setStyle] = useState<RollStyle>("normal");
  const [targetId, setTargetId] = useState("");
  const [roll, setRoll] = useState<AppRoll | null>(null);
  const [ownId, setOwnId] = useState<string | null>(null);
  const targetFieldId = useId();

  const [slotLevel, setSlotLevel] = useState<number | null>(null);
  /** The spell the open form belongs to, once its slot is used. Later rolls are part of that cast. */
  const [ownCast, setOwnCast] = useState<Attack | null>(null);
  const [castCount, setCastCount] = useState(0);

  const spells = caster ? castableSpells(caster, slotLevel) : [];
  const [pickedList, setPickedList] = useState<"spells" | "weapons" | null>(null);
  const startList = caster && spells.length > 0 && (attacks.length === 0 || prefersSpells(caster)) ? "spells" : "weapons";
  const isSpellList = spells.length > 0 && (pickedList ?? startList) === "spells";
  const listed = isSpellList ? spells : attacks;

  const target = givenTarget ?? targets?.find((t) => t.id === targetId) ?? null;
  const targetOf = (attack: Attack) => target ?? (attack.spell?.isHealing ? self ?? null : null);
  const applyOf = (attack: Attack) => (attack.spell?.isHealing ? onHeal : onDamage);

  const liveOwn = listed.find((a) => a.id === ownId) ?? null;
  const ownAttack = liveOwn && (ownCast ?? liveOwn);

  const report = (
    attack: Attack,
    rolls: Pick<AttackResult, "mode" | "attack" | "damage">,
    isRepeat: boolean
  ) => {
    const to = targetOf(attack);
    const { spell } = attack;
    onAttack({
      name: attack.name,
      targetId: to?.id ?? null,
      targetName: to?.name ?? null,
      ...rolls,
      ...(spell && {
        spell: { slotLevel: spell.slotLevel, concentration: spell.concentration, save: spell.save, isHealing: spell.isHealing },
        isRepeat,
      }),
    });
    if (!isRepeat) setSlotLevel(null);
  };

  const rollInApp = (attack: Attack, isRepeat = false) => {
    const d20s =
      attack.toHit === null
        ? []
        : rollDice([{ count: style === "normal" ? 1 : 2, sides: 20 }], Math.random).map((d) => d.value);
    const kept = d20s.length ? keptD20(d20s, style) : null;
    const damage = { ...attack.damage, dice: damageDiceFor(attack.damage, kept === 20) };
    const damageDice = rollDice(damage.dice, Math.random);
    setRoll((prev) => ({ key: (prev?.key ?? 0) + 1, attack, style, d20s, damageDice }));

    const hasDamage = !attack.spell || damage.dice.length > 0 || damage.bonus > 0;
    report(attack, {
      mode: "digital",
      attack: attack.toHit === null || kept === null
        ? null
        : { formula: attackFormula(attack.toHit, style), rawRolls: d20s, total: kept + attack.toHit, d20: kept },
      damage: hasDamage
        ? {
            formula: formatDamage(damage),
            rawRolls: damageDice.map((d) => d.value),
            total: damageTotal(damage, sum(damageDice)),
          }
        : null,
    }, isRepeat);
  };

  const pick = (attack: Attack) => {
    setOwnCast(null);
    if (mode === "app" || !hasRoll(attack)) {
      setOwnId(null);
      rollInApp(attack);
    } else {
      setOwnId(ownId === attack.id ? null : attack.id);
    }
  };

  // With your own dice, only a spell without any dice shows as a result from the app.
  const shownRoll = roll && (mode === "app" || (!ownAttack && !hasRoll(roll.attack))) ? roll : null;

  // With many attacks the result can sit below the edge, most of all on a phone.
  const resultRef = useRef<HTMLElement>(null);
  const resultKey = shownRoll ? shownRoll.key : ownAttack?.id;
  useEffect(() => {
    if (resultKey !== undefined) resultRef.current?.scrollIntoView({ block: "nearest" });
  }, [resultKey]);

  const hasResult = shownRoll !== null || (mode === "own" && ownAttack !== null);

  return (
    <div className="space-y-2">
      {targets && (
        <div>
          <FieldLabel htmlFor={targetFieldId} className="mb-1 normal-case tracking-normal">Target</FieldLabel>
          <Select id={targetFieldId} value={targetId} onChange={(e) => setTargetId(e.target.value)} className="min-h-11">
            <option value="">No target chosen</option>
            {targets.filter((t) => !t.isDown || t.id === targetId).map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}{t.detail && ` (${t.detail})`}
              </option>
            ))}
          </Select>
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        <Choice
          label="Who rolls the dice"
          value={mode}
          onChange={setMode}
          options={[["app", "App rolls"], ["own", "Own dice"]]}
          className="flex-[1_1_8.5rem]"
        />
        <Choice
          label="Advantage"
          value={style}
          onChange={setStyle}
          options={[["normal", "Normal"], ["advantage", "Adv.", "Advantage"], ["disadvantage", "Disadv.", "Disadvantage"]]}
          className="flex-[1_1_11.5rem]"
        />
      </div>

      {spells.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <Choice
            label="What to use"
            value={isSpellList ? "spells" : "weapons"}
            onChange={setPickedList}
            options={[["spells", "Spells"], ["weapons", "Weapons"]]}
            className="flex-[1_1_8.5rem]"
          />
          {isSpellList && caster && (
            <SlotPicker slots={caster.spellcasting.spellSlots} value={slotLevel} onChange={setSlotLevel} />
          )}
        </div>
      )}

      {isSpellList ? (
        <SpellList spells={spells} openId={mode === "own" ? ownId : null} isRolledByApp={mode === "app"} onPick={pick} />
      ) : (
      <ul className={cn("grid gap-1.5", isSteady && "max-md:grid-cols-[repeat(auto-fit,minmax(6.5rem,1fr))]")}>
        {attacks.map((attack) => {
          const isOpen = mode === "own" && ownId === attack.id;
          const verb = mode === "app" ? "Roll" : isOpen ? "Close" : "Use";
          return (
            <li key={attack.id} className="flex min-w-0 items-stretch gap-1">
              <button
                type="button"
                aria-label={`${verb} ${attack.name}, ${attack.summary}`}
                aria-expanded={mode === "own" ? isOpen : undefined}
                onClick={() => pick(attack)}
                className={cn(
                  "flex min-h-11 min-w-0 flex-1 items-center gap-2 rounded-lg border bg-surface-strong px-2.5 py-1 text-left transition-colors hover:border-accent",
                  isOpen ? "border-accent" : "border-line"
                )}
              >
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-base font-bold leading-tight text-foreground">{attack.name}</span>
                  <span className={cn("block text-sm leading-tight text-muted", isSteady && "max-md:truncate")}>
                    {attack.summary}
                  </span>
                </span>
                <span
                  className={cn(
                    "flex shrink-0 items-center gap-1.5 rounded-md bg-accent px-3 py-1.5 text-sm font-bold text-[color:var(--on-accent)]",
                    isSteady && "max-md:hidden"
                  )}
                >
                  {mode === "app" && <Dices size={16} aria-hidden />} {verb}
                </span>
              </button>
              {onRemove && removableIds.includes(attack.id) && (
                <Button
                  variant="ghost"
                  className="shrink-0 px-1.5"
                  aria-label={`Remove ${attack.name}`}
                  title={`Remove ${attack.name}`}
                  onClick={() => onRemove(attack.id)}
                >
                  <X size={16} aria-hidden />
                </Button>
              )}
            </li>
          );
        })}
      </ul>
      )}

      {(isSteady || hasResult) && (
        <section
          ref={resultRef}
          aria-label="Result"
          className={cn("flex flex-col justify-center rounded-lg bg-surface-strong p-2.5", isSteady && "min-h-[10.75rem]")}
        >
          {!hasResult && (
            <p className="text-center text-sm text-muted">
              {mode === "app" ? "The roll shows here." : `Pick ${isSpellList ? "a spell" : "an attack"}, then enter your dice here.`}
            </p>
          )}
          {shownRoll && (
            hasRoll(shownRoll.attack) ? (
              <AppRollResult
                key={shownRoll.key}
                roll={shownRoll}
                target={targetOf(shownRoll.attack)}
                onApply={applyOf(shownRoll.attack)}
                isApplied={isApplied}
              />
            ) : (
              <div role="status">
                <p className="text-base font-bold text-foreground">{shownRoll.attack.name} is cast</p>
                <p className="text-sm text-muted">{shownRoll.attack.summary}</p>
              </div>
            )
          )}
          {shownRoll && (shownRoll.attack.spell?.slotLevel ?? 0) > 0 && hasRoll(shownRoll.attack) && (
            <CastNote level={shownRoll.attack.spell!.slotLevel} action="Roll again" onClick={() => rollInApp(shownRoll.attack, true)} />
          )}
          {mode === "own" && ownAttack && (
            <OwnDiceForm
              key={`${ownAttack.id}-${castCount}`}
              attack={ownAttack}
              style={style}
              target={targetOf(ownAttack)}
              onApply={applyOf(ownAttack)}
              isApplied={isApplied}
              saveLabel={saveLabel}
              onAttack={(rolls) => {
                report(ownAttack, { mode: "manual", ...rolls }, ownCast !== null);
                if (ownAttack.spell?.slotLevel) setOwnCast(ownAttack);
              }}
            />
          )}
          {mode === "own" && ownCast?.spell && ownAttack && (
            <CastNote
              level={ownCast.spell.slotLevel}
              action="New cast"
              isDisabled={!liveOwn?.spell?.hasSlot}
              onClick={() => {
                setOwnCast(null);
                setCastCount((n) => n + 1);
              }}
            />
          )}
        </section>
      )}
    </div>
  );
}

/** Choosing a slot casts every spell that fits with it. Pressing it again goes back to the spell's own level. */
function SlotPicker({
  slots, value, onChange,
}: {
  slots: SpellSlot[];
  value: number | null;
  onChange: (level: number | null) => void;
}) {
  const levels = slots.filter((s) => s.total > 0);
  if (!levels.length) return null;
  return (
    <div role="group" aria-label="Spell slots" className="flex min-w-0 flex-wrap items-center gap-1">
      <span className="mr-0.5 text-sm text-muted">Slots</span>
      {levels.map(({ level, total, used }) => {
        const left = total - used;
        const isOn = value === level;
        const label = `Level ${level} slots, ${left} of ${total} left`;
        return (
          <button
            key={level}
            type="button"
            aria-pressed={isOn}
            aria-label={label}
            title={`${label}. Choose to cast with this level.`}
            disabled={left === 0}
            onClick={() => onChange(isOn ? null : level)}
            className={cn(
              "min-h-10 rounded-lg border px-2 text-sm disabled:opacity-50",
              isOn ? "border-accent bg-accent text-[color:var(--on-accent)]" : "border-line bg-surface-strong text-foreground hover:border-accent"
            )}
          >
            Lv {level} <b className="font-mono">{left}/{total}</b>
          </button>
        );
      })}
    </div>
  );
}

/** Two narrow columns, so a long spell list still leaves room for the result. */
function SpellList({
  spells, openId, isRolledByApp, onPick,
}: {
  spells: Attack[];
  openId: string | null;
  isRolledByApp: boolean;
  onPick: (spell: Attack) => void;
}) {
  return (
    <ul className="grid grid-cols-2 gap-1.5">
      {spells.map((attack) => {
        const spell = attack.spell!;
        const isOpen = attack.id === openId;
        const slotText = !spell.hasSlot
          ? `no level ${spell.slotLevel} slots`
          : spell.slotLevel > spell.level ? `level ${spell.slotLevel} slot` : "";
        const detail = [slotText, attack.summary].filter(Boolean).join(", ");
        return (
          <li key={attack.id} className="flex min-w-0">
            <button
              type="button"
              disabled={!spell.hasSlot && !isOpen}
              aria-expanded={isRolledByApp || !hasRoll(attack) ? undefined : isOpen}
              aria-label={`Cast ${attack.name}, ${spell.level ? `level ${spell.level}` : "cantrip"}, ${detail}`}
              title={detail}
              onClick={() => onPick(attack)}
              className={cn(
                "flex min-h-11 min-w-0 flex-1 items-center gap-2 rounded-lg border bg-surface-strong px-2 py-1 text-left transition-colors hover:border-accent disabled:opacity-50 disabled:hover:border-line",
                isOpen ? "border-accent" : "border-line"
              )}
            >
              <span aria-hidden className="w-3 shrink-0 text-center font-mono text-sm font-bold text-accent">
                {spell.level || "C"}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-base font-bold leading-tight text-foreground">{attack.name}</span>
                <span className="block truncate text-sm leading-tight text-muted">{detail}</span>
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

function CastNote({
  level, action, isDisabled, onClick,
}: {
  level: number;
  action: string;
  isDisabled?: boolean;
  onClick: () => void;
}) {
  return (
    <div className="mt-1.5 flex items-center justify-between gap-2 text-sm text-muted">
      <span>Level {level} slot used. More rolls are free.</span>
      <Button variant="outline" className="min-h-10 shrink-0 px-3 py-1" disabled={isDisabled} onClick={onClick}>{action}</Button>
    </div>
  );
}

const sum = (dice: RolledDie[]) => dice.reduce((n, d) => n + d.value, 0);

const OUTCOME_TEXT: Record<AttackOutcome, string> = {
  critical: "Critical hit",
  hit: "Hit",
  miss: "Miss",
  unknown: "",
};

export function Outcome({ outcome, ac }: { outcome: AttackOutcome; ac: number | null }) {
  if (outcome === "unknown") return null;
  return (
    <span
      className={cn(
        "rounded-md px-2 py-0.5 text-sm font-bold",
        outcome === "miss" ? "bg-hp-zero-bg text-hp-zero" : "bg-hp-full-bg text-hp-full"
      )}
    >
      {OUTCOME_TEXT[outcome]}
      {outcome !== "critical" && ac !== null && ` (AC ${ac})`}
    </span>
  );
}

function AppRollResult({
  roll, target, onApply, isApplied,
}: {
  roll: AppRoll;
  target: AttackTarget | null;
  onApply?: OnDamage;
  isApplied?: IsApplied;
}) {
  const [isSettled, setIsSettled] = useState(false);
  const { attack, d20s, damageDice, style } = roll;
  const kept = d20s.length ? keptD20(d20s, style) : null;
  const outcome =
    kept !== null && attack.toHit !== null ? attackOutcome(kept, attack.toHit, target?.ac ?? null) : "unknown";
  const damage = damageTotal(attack.damage, sum(damageDice));
  const allDice = [...d20s.map((value) => ({ sides: 20, value })), ...damageDice];

  return (
    <div>
      <p className="mb-1 truncate text-sm font-bold text-foreground">{attack.name}</p>
      <DiceRoll
        dice={allDice}
        size={44}
        droppedIndex={d20s.length === 2 ? 1 - d20s.indexOf(kept!) : undefined}
        onSettled={() => setIsSettled(true)}
      />
      {/* Space is kept while the dice roll, so nothing jumps when they land. */}
      <div aria-live="polite" className={cn("mt-1.5 space-y-1.5", !isSettled && "invisible")}>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          {kept !== null && attack.toHit !== null && (
            <span className="text-sm text-muted">
              To hit <b className="font-mono text-xl text-foreground">{kept + attack.toHit}</b>{" "}
              ({kept} {formatMod(attack.toHit)})
            </span>
          )}
          {attack.spell?.save && <SaveNote save={attack.spell.save} />}
          <span className={cn("text-sm text-muted", outcome === "miss" && "opacity-60")}>
            {attack.spell?.isHealing ? "Healing" : "Damage"} <b className="font-mono text-xl text-foreground">{damage}</b>
          </span>
          <Outcome outcome={outcome} ac={target?.ac ?? null} />
        </div>
        {onApply && (
          <ApplyDamage
            attack={attack}
            amount={damage}
            target={target}
            isMiss={outcome === "miss"}
            onApply={onApply}
            isApplied={isApplied}
          />
        )}
      </div>
    </div>
  );
}

const SaveNote = ({ save }: { save: string }) => (
  <span className="text-sm text-muted">Save <b className="text-base text-foreground">{save}</b></span>
);

/** One roll that may land on several targets, such as Fireball. */
const canSpread = (attack: Attack) => attack.spell !== undefined && attack.toHit === null;

const applyTexts = (attack: Attack, target: AttackTarget, amount: number) =>
  attack.spell?.isHealing
    ? { button: `Heal ${target.name} ${amount}`, done: `${target.name} regained ${amount} HP.` }
    : { button: `Apply ${amount} to ${target.name}`, done: `${amount} damage applied to ${target.name}.` };

const isUndone = (applied: Applied | null, isApplied?: IsApplied) =>
  Boolean(applied?.eventId && isApplied && !isApplied(applied.eventId));

/** The app suggests, the DM decides: a miss can still be applied. */
function ApplyDamage({
  attack, amount, target, isMiss, onApply, isApplied,
}: {
  attack: Attack;
  amount: number;
  target: AttackTarget | null;
  isMiss: boolean;
  onApply: OnDamage;
  isApplied?: IsApplied;
}) {
  const [applied, setApplied] = useState<Applied[]>([]);
  const standing = applied.filter((a) => !isUndone(a, isApplied));
  const shown = canSpread(attack) ? standing.find((a) => a.targetId === target?.id) : standing.at(-1);
  if (shown) return <p role="status" className="text-sm font-bold text-foreground">{shown.text}</p>;

  const isHealing = attack.spell?.isHealing;
  if (!target) {
    return <p className="text-sm text-muted">Choose a target to apply the {isHealing ? "healing" : "damage"}.</p>;
  }
  if (amount <= 0) return <p className="text-sm text-muted">No damage to apply.</p>;

  const half = isHealing ? 0 : Math.floor(amount / 2);
  const deal = (n: number) => {
    const eventId = onApply(target.id, n);
    setApplied([...standing, { eventId, targetId: target.id, text: applyTexts(attack, target, n).done }]);
  };
  return (
    <div className="flex flex-wrap gap-2">
      <Button
        variant={isMiss ? "outline" : "primary"}
        className="min-h-10 min-w-0 flex-1"
        onClick={() => deal(amount)}
      >
        <span className="truncate">
          {isMiss ? `Apply ${amount} anyway` : applyTexts(attack, target, amount).button}
        </span>
      </Button>
      {half > 0 && (
        <Button variant="outline" className="min-h-10 shrink-0" onClick={() => deal(half)}>
          Half ({half})
        </Button>
      )}
    </div>
  );
}

function OwnDiceForm({
  attack, style, target, saveLabel, onAttack, onApply, isApplied,
}: {
  attack: Attack;
  style: RollStyle;
  target: AttackTarget | null;
  saveLabel: string;
  onAttack: (rolls: Pick<AttackResult, "attack" | "damage">) => void;
  onApply?: OnDamage;
  isApplied?: IsApplied;
}) {
  const [d20Text, setD20Text] = useState("");
  const [damageText, setDamageText] = useState("");
  const [done, setDone] = useState<string | null>(null);
  // Rolls already recorded for the attack in the fields, so they are not recorded twice.
  const [isAttackSaved, setIsAttackSaved] = useState(false);
  const [isDamageSaved, setIsDamageSaved] = useState(false);
  const [applied, setApplied] = useState<(Applied & { d20Text: string; damageText: string }) | null>(null);
  const id = useId();

  // The same roll can be applied to the next target.
  if (canSpread(attack) && applied && done && target && target.id !== applied.targetId) {
    setApplied(null);
    setDone(null);
  }

  // Undo brings the numbers back, so the DM can pick another target or half damage.
  if (applied && isUndone(applied, isApplied)) {
    setApplied(null);
    setDone(null);
    setD20Text(applied.d20Text);
    setDamageText(applied.damageText);
    setIsAttackSaved(true);
    setIsDamageSaved(true);
  }

  const { toHit } = attack;
  const d20 = d20Text === "" ? null : Number(d20Text);
  const isD20Valid = d20 !== null && Number.isInteger(d20) && d20 >= 1 && d20 <= 20;
  const outcome =
    toHit !== null && isD20Valid ? attackOutcome(d20, toHit, target?.ac ?? null) : "unknown";
  const dice = damageDiceFor(attack.damage, outcome === "critical");
  const range = diceRange(dice);
  const diceSum = damageText === "" ? null : Number(damageText);
  const isDamageValid = diceSum !== null && Number.isInteger(diceSum) && diceSum >= 0;
  const isOutsideRange = isDamageValid && (diceSum < range.min || diceSum > range.max);
  // An attack without dice, such as "1 piercing", has nothing to roll for damage.
  const damage = dice.length === 0
    ? damageTotal(attack.damage, 0)
    : isDamageValid ? damageTotal(attack.damage, diceSum) : null;
  const { bonus } = attack.damage;
  const isHealing = attack.spell?.isHealing;

  const isMiss = outcome === "miss";
  const isMissOnly = isMiss && !isDamageValid;

  const finish = (dealt: number | null) => {
    const attackRoll = toHit !== null && isD20Valid && !isAttackSaved
      ? { formula: attackFormula(toHit, style), rawRolls: [d20], total: d20 + toHit, d20 }
      : null;
    const damageRoll = dealt !== null && damage !== null && !isDamageSaved
      ? { formula: formatDamage({ dice, bonus }), rawRolls: isDamageValid ? [diceSum] : [], total: damage }
      : null;
    if (attackRoll || damageRoll) onAttack({ attack: attackRoll, damage: damageRoll });

    // Only the d20 so far: keep it, because a critical hit changes which damage dice to roll.
    if (damage === null && !isMissOnly) {
      setIsAttackSaved(true);
      setDone("Attack roll saved. Enter the damage dice if it hits.");
      return;
    }
    if (dealt !== null && target && onApply) {
      const eventId = onApply(target.id, dealt);
      const text = applyTexts(attack, target, dealt).done;
      setApplied({ eventId, targetId: target.id, text, d20Text, damageText });
      setDone(text);
      if (canSpread(attack)) {
        setIsDamageSaved(true);
        return;
      }
    } else {
      setDone("Done. Enter new numbers to attack again.");
    }
    setD20Text("");
    setDamageText("");
    setIsAttackSaved(false);
    setIsDamageSaved(false);
  };

  const canApply = Boolean(target && onApply) && damage !== null && damage > 0 && !isMissOnly;
  const hasEntry = (isD20Valid && !isAttackSaved) || (isDamageValid && !isDamageSaved);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (canApply) finish(damage);
    else if (hasEntry) finish(isMissOnly ? null : damage);
  };
  const editD20 = (text: string) => {
    // A new number after a saved roll is a new attack.
    if (isAttackSaved) setDamageText("");
    setIsAttackSaved(false);
    setIsDamageSaved(false);
    setApplied(null);
    setDone(null);
    setD20Text(text);
  };
  const editDamage = (text: string) => {
    setIsDamageSaved(false);
    setApplied(null);
    setDone(null);
    setDamageText(text);
  };

  return (
    <form onSubmit={submit} className="space-y-2">
      {attack.spell?.save && <p><SaveNote save={attack.spell.save} /></p>}
      <div className={cn("grid items-end gap-3", toHit !== null && dice.length > 0 && "grid-cols-2")}>
      {toHit !== null && (
        <Step
          id={`${id}-d20`}
          tip={
            <>
              Roll <b>{style === "normal" ? "1d20" : "2d20"}</b>
              {style !== "normal" && `, use the ${style === "advantage" ? "higher" : "lower"}`}
              . The app adds {formatMod(toHit)}.
              {target?.ac != null && <> Hits on <b>{neededToHit(toHit, target.ac)}</b> or more.</>}
            </>
          }
          label="d20 shows"
          value={d20Text}
          onChange={editD20}
          warning={d20 !== null && !isD20Valid ? "Enter the number on the die, 1 to 20." : null}
          result={
            isD20Valid && (
              <>
                <b className="font-mono text-xl text-foreground">{d20 + toHit}</b> to hit
              </>
            )
          }
        />
      )}

      {dice.length > 0 ? (
        <Step
          id={`${id}-damage`}
          tip={
            <>
              {outcome === "critical" ? "Critical, double dice: roll" : toHit !== null ? "On a hit, roll" : "Roll"}{" "}
              <b>{formatDice(dice)}</b>.
              {bonus !== 0 && ` The app adds ${formatMod(bonus)}.`}
            </>
          }
          label="Dice total"
          value={damageText}
          onChange={editDamage}
          warning={
            isOutsideRange
              ? `${formatDice(dice)} gives ${range.min} to ${range.max}. Leave out the bonus.`
              : null
          }
          result={
            isDamageValid && (
              <><b className="font-mono text-xl text-foreground">{damage}</b> {isHealing ? "healing" : "damage"}</>
            )
          }
        />
      ) : (
        attack.damage.bonus > 0 || !attack.spell ? (
          <p className="text-sm text-foreground">Damage is always <b>{damage}</b>, with no dice to roll.</p>
        ) : null
      )}
      </div>

      {done ? (
        <p role="status" className="text-sm font-bold text-foreground">{done}</p>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          <Outcome outcome={outcome} ac={target?.ac ?? null} />
          {canApply ? (
            <>
              <Button type="submit" variant={isMiss ? "outline" : "primary"} className="min-h-10 min-w-0 flex-1">
                <span className="truncate">
                  {isMiss ? `Apply ${damage} anyway` : applyTexts(attack, target!, damage!).button}
                </span>
              </Button>
              {damage! > 1 && !isHealing && (
                <Button variant="outline" type="button" className="min-h-10 shrink-0" onClick={() => finish(Math.floor(damage! / 2))}>
                  Half ({Math.floor(damage! / 2)})
                </Button>
              )}
            </>
          ) : (
            <Button type="submit" disabled={!hasEntry} className="min-h-10 flex-1 disabled:opacity-40">
              {isMissOnly && onApply ? "Save miss" : saveLabel}
            </Button>
          )}
        </div>
      )}
    </form>
  );
}

function Step({
  id, tip, label, value, onChange, warning, result,
}: {
  id: string;
  tip: ReactNode;
  label: string;
  value: string;
  onChange: (value: string) => void;
  warning: string | null;
  result: ReactNode;
}) {
  return (
    <div>
      <p id={`${id}-tip`} className="mb-1 text-sm leading-snug text-foreground">{tip}</p>
      <label htmlFor={id} className="block text-sm text-muted">{label}</label>
      <div className="flex items-center gap-2 text-sm text-muted">
        <Input
          id={id}
          type="number"
          inputMode="numeric"
          min={0}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          aria-describedby={`${id}-tip`}
          className="h-11 w-16 shrink-0 bg-surface px-1 text-center font-mono text-base font-bold"
        />
        <span aria-live="polite" className="min-w-0">{result}</span>
      </div>
      {warning && <p role="status" className="mt-1 text-sm font-semibold text-hp-low">{warning}</p>}
    </div>
  );
}

function Choice<T extends string>({
  label, value, onChange, options, className,
}: {
  label: string;
  value: T;
  onChange: (value: T) => void;
  /** The value, what the button says, and the full word where that is shortened. */
  options: [T, string, string?][];
  className?: string;
}) {
  return (
    <div role="group" aria-label={label} className={cn("flex rounded-lg border border-line bg-surface-strong p-0.5", className)}>
      {options.map(([option, text, full]) => (
        <button
          key={option}
          type="button"
          aria-label={full}
          title={full}
          aria-pressed={value === option}
          onClick={() => onChange(option)}
          className={cn(
            "min-h-9 flex-1 whitespace-nowrap rounded-md px-1.5 text-sm font-semibold transition-colors",
            value === option ? "bg-accent text-[color:var(--on-accent)]" : "text-muted hover:text-foreground"
          )}
        >
          {text}
        </button>
      ))}
    </div>
  );
}
