import { cn } from "../../components/ui";
import {
  ABILITY_ABBREV, ABILITY_LABELS, ALL_SKILLS, SKILL_ABILITY, SKILL_LABELS,
  cycleSkillProficiency, formatMod, getAbilityMod, getSaveTotal, getSkillTotal,
} from "../../lib/engine/pcEngine";
import type { AbilityScores } from "../../lib/models/types";
import { Block, NumberField, type SheetProps } from "./Block";

const ABILITIES = Object.keys(ABILITY_ABBREV) as (keyof AbilityScores)[];

/** Ability scores with their saving throws, and the skills. */
export function StatsPanel({ pc, up }: SheetProps) {
  return (
    <>
      <Block title="Abilities and saves">
        <ul className="grid grid-cols-3 gap-2">
          {ABILITIES.map((ab) => {
            const isProficient = pc.saveProficiencies[ab];
            return (
              <li key={ab} className="rounded-lg bg-surface-strong p-1.5 text-center">
                <span className="text-sm font-bold uppercase text-muted" title={ABILITY_LABELS[ab]}>
                  {ABILITY_ABBREV[ab]}
                </span>
                <span className="flex items-center justify-center gap-1.5">
                  <span className="font-mono text-2xl font-bold">{formatMod(getAbilityMod(pc.abilities[ab]))}</span>
                  <NumberField
                    label={`${ABILITY_LABELS[ab]} score`}
                    min={1}
                    max={30}
                    value={pc.abilities[ab]}
                    onChange={(value) => up({ abilities: { ...pc.abilities, [ab]: value } })}
                    className="w-10 px-0 py-1"
                  />
                </span>
                <button
                  type="button"
                  aria-pressed={isProficient}
                  title={isProficient ? "Proficient in this save" : "Not proficient in this save"}
                  onClick={() => up({ saveProficiencies: { ...pc.saveProficiencies, [ab]: !isProficient } })}
                  className="mt-0.5 flex min-h-9 w-full items-center justify-center gap-1.5 rounded-md hover:bg-surface-raised"
                >
                  <Dot isFilled={isProficient} />
                  Save <b className="font-mono">{formatMod(getSaveTotal(pc, ab))}</b>
                </button>
              </li>
            );
          })}
        </ul>
      </Block>

      <Block title="Skills">
        <ul className="columns-1 gap-x-4 min-[24rem]:columns-2">
          {ALL_SKILLS.map((skill) => {
            const level = pc.skillProficiencies?.[skill] ?? "none";
            return (
              <li key={skill} className="flex min-h-9 break-inside-avoid items-center gap-1">
                <button
                  type="button"
                  title={`Proficiency: ${level}`}
                  aria-label={`${SKILL_LABELS[skill]} proficiency: ${level}`}
                  onClick={() =>
                    up({ skillProficiencies: { ...pc.skillProficiencies, [skill]: cycleSkillProficiency(level) } })
                  }
                  className="flex h-9 w-7 shrink-0 items-center justify-center"
                >
                  <Dot isFilled={level !== "none"}>{level === "expertise" && "E"}</Dot>
                </button>
                <span className="min-w-0 flex-1 leading-tight">
                  {SKILL_LABELS[skill]}{" "}
                  <span className="text-xs text-muted">{ABILITY_ABBREV[SKILL_ABILITY[skill]]}</span>
                </span>
                <b className="font-mono">{formatMod(getSkillTotal(pc, skill))}</b>
              </li>
            );
          })}
        </ul>
        <p className="mt-2 text-sm text-muted">A filled circle is proficient, E is expertise.</p>
      </Block>
    </>
  );
}

const Dot = ({ isFilled, children }: { isFilled: boolean; children?: React.ReactNode }) => (
  <span
    className={cn(
      "flex size-4 shrink-0 items-center justify-center rounded-full border-2 text-[0.625rem] font-bold leading-none",
      isFilled ? "border-accent bg-accent text-[color:var(--on-accent)]" : "border-muted"
    )}
  >
    {children}
  </span>
);
