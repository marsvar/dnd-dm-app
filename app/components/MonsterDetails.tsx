import type { ReactNode } from "react";
import { formatMod, getAbilityMod } from "../lib/engine/pcEngine";
import { getChallengeXp } from "../lib/engine/selectors";
import type { Monster } from "../lib/models/types";
import { ParticipantAvatar } from "./ParticipantAvatar";

const ABILITIES = ["str", "dex", "con", "int", "wis", "cha"] as const;

/** The whole stat block. */
export function MonsterDetails({ monster: m, children }: { monster: Monster; children?: ReactNode }) {
  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3">
        <ParticipantAvatar name={m.name} visual={m.visual} size="lg" />
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-xl font-semibold">{m.name}</h2>
          <p className="text-sm text-muted">{[`${m.size} ${m.type}`, m.alignment].filter(Boolean).join(", ")}</p>
        </div>
        {children}
      </div>

      <dl className="grid grid-cols-2 gap-2 text-center sm:grid-cols-4">
        <Fact label="AC" value={m.ac} />
        <Fact label="HP" value={m.hp} />
        <Fact label={`CR, ${getChallengeXp(m.challenge)} XP`} value={m.challenge} />
        <Fact label="Speed" value={m.speed} />
      </dl>

      <dl className="grid grid-cols-6 gap-1 text-center">
        {ABILITIES.map((a) => (
          <div key={a} className="rounded-lg bg-surface-strong py-1">
            <dt className="text-xs font-bold uppercase text-muted">{a}</dt>
            <dd className="font-mono text-base font-bold leading-tight">{formatMod(getAbilityMod(m.abilities[a]))}</dd>
            <dd className="text-xs text-muted">{m.abilities[a]}</dd>
          </div>
        ))}
      </dl>

      {(m.senses || m.languages) && (
        <div className="space-y-1">
          {m.senses && <p><b>Senses</b> {m.senses}</p>}
          {m.languages && <p><b>Languages</b> {m.languages}</p>}
        </div>
      )}
      <Paragraphs title="Traits" texts={m.traits} />
      <Paragraphs title="Actions" texts={m.actions} />
    </div>
  );
}

const Fact = ({ label, value }: { label: string; value: string | number }) => (
  <div className="flex flex-col-reverse justify-end rounded-lg bg-surface-strong px-2 py-1.5">
    <dt className="text-xs text-muted">{label}</dt>
    <dd className="font-mono text-base font-bold leading-snug">{value}</dd>
  </div>
);

const Paragraphs = ({ title, texts }: { title: string; texts?: string[] }) =>
  texts?.length ? (
    <section>
      <h3 className="mb-1 text-base">{title}</h3>
      <div className="space-y-1.5 leading-snug">{texts.map((t, i) => <p key={i}>{t}</p>)}</div>
    </section>
  ) : null;
