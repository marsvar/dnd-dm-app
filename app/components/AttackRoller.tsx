"use client";

/**
 * Pick an attack, then let the app roll it or enter what your own dice show.
 * On the DM's combat screen the result is judged against the target's AC and the damage
 * can be applied. Players choose a target too, but never see its AC or hit points.
 */

import { useId, useState, type FormEvent, type ReactNode } from "react";
import { Dices, X } from "lucide-react";
import {
  attackFormula, attackOutcome, damageDiceFor, damageTotal, diceRange, formatDamage, formatDice,
  keptD20, neededToHit, rollDice,
  type Attack, type AttackOutcome, type AttackResult, type RolledDie, type RollStyle,
} from "../lib/engine/attacks";
import { formatMod } from "../lib/engine/pcEngine";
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
type Applied = { eventId: string | null; text: string };

interface Props {
  attacks: Attack[];
  /** Called once for each finished attack, before any damage is applied. */
  onAttack: (result: AttackResult) => void;
  /** Saves an attack without applying it. Players send it to the DM. */
  saveLabel?: string;
  targets?: AttackTarget[];
  /** Only the DM applies damage. Returns the id of the damage event. */
  onDamage?: OnDamage;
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
  attacks, onAttack, saveLabel = "Save roll", targets, onDamage, isApplied, onRemove, removableIds = [],
}: Props) {
  const [mode, setMode] = useDiceMode();
  const [style, setStyle] = useState<RollStyle>("normal");
  const [targetId, setTargetId] = useState("");
  const [roll, setRoll] = useState<AppRoll | null>(null);
  const [ownId, setOwnId] = useState<string | null>(null);
  const targetFieldId = useId();

  const target = targets?.find((t) => t.id === targetId) ?? null;
  const resultBase = (attack: Attack) => ({
    name: attack.name, targetId: target?.id ?? null, targetName: target?.name ?? null,
  });

  const rollInApp = (attack: Attack) => {
    const d20s =
      attack.toHit === null
        ? []
        : rollDice([{ count: style === "normal" ? 1 : 2, sides: 20 }], Math.random).map((d) => d.value);
    const kept = d20s.length ? keptD20(d20s, style) : null;
    const damage = { ...attack.damage, dice: damageDiceFor(attack.damage, kept === 20) };
    const damageDice = rollDice(damage.dice, Math.random);
    setRoll((prev) => ({ key: (prev?.key ?? 0) + 1, attack, style, d20s, damageDice }));

    onAttack({
      ...resultBase(attack),
      mode: "digital",
      attack: attack.toHit === null || kept === null
        ? null
        : { formula: attackFormula(attack.toHit, style), rawRolls: d20s, total: kept + attack.toHit, d20: kept },
      damage: {
        formula: formatDamage(damage),
        rawRolls: damageDice.map((d) => d.value),
        total: damageTotal(damage, sum(damageDice)),
      },
    });
  };

  return (
    <div className="space-y-3">
      <Choice
        label="Who rolls the dice"
        value={mode}
        onChange={setMode}
        options={[["app", "App rolls"], ["own", "I roll my own dice"]]}
      />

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

      <Choice
        label="Advantage"
        value={style}
        onChange={setStyle}
        options={[["normal", "Normal"], ["advantage", "Advantage"], ["disadvantage", "Disadvantage"]]}
      />

      <ul className="space-y-2">
        {attacks.map((attack) => {
          const isOpen = mode === "own" && ownId === attack.id;
          return (
            <li key={attack.id} className="rounded-xl border border-black/10 bg-surface-strong p-2.5">
              <div className="flex items-center gap-2">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-base font-bold text-foreground">{attack.name}</p>
                  <p className="text-sm leading-snug text-muted">{attack.summary}</p>
                </div>
                {onRemove && removableIds.includes(attack.id) && (
                  <Button
                    variant="ghost"
                    className="min-h-11 shrink-0 px-2"
                    aria-label={`Remove ${attack.name}`}
                    onClick={() => onRemove(attack.id)}
                  >
                    <X size={14} aria-hidden /> Remove
                  </Button>
                )}
                {mode === "app" ? (
                  <Button
                    className="min-h-11 shrink-0 gap-1.5"
                    aria-label={`Roll ${attack.name}`}
                    onClick={() => rollInApp(attack)}
                  >
                    <Dices size={16} aria-hidden /> Roll
                  </Button>
                ) : (
                  <Button
                    variant={isOpen ? "outline" : "primary"}
                    className="min-h-11 shrink-0"
                    aria-expanded={isOpen}
                    aria-label={isOpen ? `Close ${attack.name}` : `Use ${attack.name}`}
                    onClick={() => setOwnId(isOpen ? null : attack.id)}
                  >
                    {isOpen ? "Close" : "Use"}
                  </Button>
                )}
              </div>

              {mode === "app" && roll?.attack.id === attack.id && (
                <AppRollResult
                  key={roll.key}
                  roll={roll}
                  target={target}
                  onDamage={onDamage}
                  isApplied={isApplied}
                />
              )}
              {isOpen && (
                <OwnDiceForm
                  attack={attack}
                  style={style}
                  target={target}
                  onDamage={onDamage}
                  isApplied={isApplied}
                  saveLabel={saveLabel}
                  onAttack={(rolls) => onAttack({ ...resultBase(attack), mode: "manual", ...rolls })}
                />
              )}
            </li>
          );
        })}
      </ul>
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
  roll, target, onDamage, isApplied,
}: {
  roll: AppRoll;
  target: AttackTarget | null;
  onDamage?: OnDamage;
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
    <div className="mt-2 border-t border-black/10 pt-2">
      <DiceRoll
        dice={allDice}
        droppedIndex={d20s.length === 2 ? 1 - d20s.indexOf(kept!) : undefined}
        onSettled={() => setIsSettled(true)}
      />
      {/* Space is kept while the dice roll, so nothing jumps when they land. */}
      <div aria-live="polite" className={cn("mt-2 space-y-2", !isSettled && "invisible")}>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          {kept !== null && attack.toHit !== null && (
            <span className="text-sm text-muted">
              To hit <b className="font-mono text-xl text-foreground">{kept + attack.toHit}</b>{" "}
              ({kept} {formatMod(attack.toHit)})
            </span>
          )}
          <span className={cn("text-sm text-muted", outcome === "miss" && "opacity-60")}>
            Damage <b className="font-mono text-xl text-foreground">{damage}</b>
          </span>
          <Outcome outcome={outcome} ac={target?.ac ?? null} />
        </div>
        {onDamage && (
          <ApplyDamage
            amount={damage}
            target={target}
            isMiss={outcome === "miss"}
            onDamage={onDamage}
            isApplied={isApplied}
          />
        )}
      </div>
    </div>
  );
}

const isUndone = (applied: Applied | null, isApplied?: IsApplied) =>
  Boolean(applied?.eventId && isApplied && !isApplied(applied.eventId));

/** The app suggests, the DM decides: a miss can still be applied. */
function ApplyDamage({
  amount, target, isMiss, onDamage, isApplied,
}: {
  amount: number;
  target: AttackTarget | null;
  isMiss: boolean;
  onDamage: OnDamage;
  isApplied?: IsApplied;
}) {
  const [applied, setApplied] = useState<Applied | null>(null);
  if (applied && !isUndone(applied, isApplied)) {
    return <p role="status" className="text-sm font-bold text-foreground">{applied.text}</p>;
  }
  if (!target) return <p className="text-sm text-muted">Choose a target to apply the damage.</p>;
  if (amount <= 0) return <p className="text-sm text-muted">No damage to apply.</p>;

  const half = Math.floor(amount / 2);
  const deal = (n: number) => {
    const eventId = onDamage(target.id, n);
    setApplied({ eventId, text: `${n} damage applied to ${target.name}.` });
  };
  return (
    <div className="flex flex-wrap gap-2">
      <Button
        variant={isMiss ? "outline" : "primary"}
        className="min-h-11 min-w-0 flex-1"
        onClick={() => deal(amount)}
      >
        <span className="truncate">
          {isMiss ? `Apply ${amount} anyway` : `Apply ${amount} to ${target.name}`}
        </span>
      </Button>
      {half > 0 && (
        <Button variant="outline" className="min-h-11 shrink-0" onClick={() => deal(half)}>
          Half ({half})
        </Button>
      )}
    </div>
  );
}

function OwnDiceForm({
  attack, style, target, saveLabel, onAttack, onDamage, isApplied,
}: {
  attack: Attack;
  style: RollStyle;
  target: AttackTarget | null;
  saveLabel: string;
  onAttack: (rolls: Pick<AttackResult, "attack" | "damage">) => void;
  onDamage?: OnDamage;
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
    if (dealt !== null && target && onDamage) {
      const eventId = onDamage(target.id, dealt);
      const text = `${dealt} damage applied to ${target.name}.`;
      setApplied({ eventId, text, d20Text, damageText });
      setDone(text);
    } else {
      setDone("Done. Enter new numbers to attack again.");
    }
    setD20Text("");
    setDamageText("");
    setIsAttackSaved(false);
    setIsDamageSaved(false);
  };

  const canApply = Boolean(target && onDamage) && damage !== null && damage > 0 && !isMissOnly;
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
    <form onSubmit={submit} className="mt-2 space-y-3 border-t border-black/10 pt-2">
      {toHit !== null && (
        <Step
          id={`${id}-d20`}
          tip={
            <>
              Roll <b>{style === "normal" ? "1d20" : "2d20"}</b>
              {style !== "normal" && ` and use the ${style === "advantage" ? "higher" : "lower"} one`}
              . The app adds {formatMod(toHit)}.
              {target?.ac != null && (
                <> You need <b>{neededToHit(toHit, target.ac)}</b> or more on the die to hit {target.name}.</>
              )}
            </>
          }
          label="d20 shows"
          value={d20Text}
          onChange={editD20}
          warning={d20 !== null && !isD20Valid ? "Enter the number on the die, 1 to 20." : null}
          result={
            isD20Valid && (
              <>
                <b className="font-mono text-xl text-foreground">{d20 + toHit}</b>{" "}
                <Outcome outcome={outcome} ac={target?.ac ?? null} />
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
              {outcome === "critical" ? "Critical hit, so double the dice. " : toHit !== null ? "On a hit, " : ""}
              {outcome === "critical" || toHit === null ? "Roll" : "roll"} <b>{formatDice(dice)}</b> and add the dice together.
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
              <><b className="font-mono text-xl text-foreground">{damage}</b> damage</>
            )
          }
        />
      ) : (
        <p className="text-sm text-foreground">Damage is always <b>{damage}</b>, with no dice to roll.</p>
      )}

      {done ? (
        <p role="status" className="text-sm font-bold text-foreground">{done}</p>
      ) : (
        <div className="flex flex-wrap gap-2">
          {canApply ? (
            <>
              <Button type="submit" variant={isMiss ? "outline" : "primary"} className="min-h-11 min-w-0 flex-1">
                <span className="truncate">
                  {isMiss ? `Apply ${damage} anyway` : `Apply ${damage} to ${target!.name}`}
                </span>
              </Button>
              {damage! > 1 && (
                <Button variant="outline" type="button" className="min-h-11 shrink-0" onClick={() => finish(Math.floor(damage! / 2))}>
                  Half ({Math.floor(damage! / 2)})
                </Button>
              )}
            </>
          ) : (
            <Button type="submit" disabled={!hasEntry} className="min-h-11 flex-1 disabled:opacity-40">
              {isMissOnly && onDamage ? "Save miss" : saveLabel}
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
      <p id={`${id}-tip`} className="mb-1.5 text-sm leading-snug text-foreground">{tip}</p>
      <div className="flex items-center gap-2 text-sm text-muted">
        <label htmlFor={id} className="w-20 shrink-0">{label}</label>
        <Input
          id={id}
          type="number"
          inputMode="numeric"
          min={0}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          aria-describedby={`${id}-tip`}
          className="h-11 w-20 shrink-0 bg-surface text-center font-mono text-base font-bold"
        />
        <span aria-live="polite" className="min-w-0">{result}</span>
      </div>
      {warning && <p role="status" className="mt-1 text-sm font-semibold text-hp-low">{warning}</p>}
    </div>
  );
}

function Choice<T extends string>({
  label, value, onChange, options,
}: {
  label: string;
  value: T;
  onChange: (value: T) => void;
  options: [T, string][];
}) {
  return (
    <div role="group" aria-label={label} className="flex rounded-xl border border-black/10 bg-surface-strong p-0.5">
      {options.map(([option, text]) => (
        <button
          key={option}
          type="button"
          aria-pressed={value === option}
          onClick={() => onChange(option)}
          className={cn(
            "min-h-10 flex-1 rounded-[10px] px-2 text-sm font-semibold transition-colors",
            value === option ? "bg-accent text-[color:var(--on-accent)]" : "text-muted hover:text-foreground"
          )}
        >
          {text}
        </button>
      ))}
    </div>
  );
}
