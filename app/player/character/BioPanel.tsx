import { Input, Textarea } from "../../components/ui";
import type { Pc } from "../../lib/models/types";
import { Block, NumberField, type SheetProps } from "./Block";

type TextKey =
  | "className" | "race" | "background" | "alignment" | "speed"
  | "proficiencies" | "equipment" | "notes" | "personalityTraits" | "ideals" | "bonds" | "flaws";

const SHORT: { key: TextKey; label: string }[] = [
  { key: "className", label: "Class" },
  { key: "race", label: "Race" },
  { key: "background", label: "Background" },
  { key: "alignment", label: "Alignment" },
  { key: "speed", label: "Speed" },
];

const LONG: { key: TextKey; label: string; rows: number }[] = [
  { key: "equipment", label: "Equipment", rows: 4 },
  { key: "proficiencies", label: "Proficiencies and languages", rows: 3 },
  { key: "personalityTraits", label: "Personality", rows: 2 },
  { key: "ideals", label: "Ideals", rows: 2 },
  { key: "bonds", label: "Bonds", rows: 2 },
  { key: "flaws", label: "Flaws", rows: 2 },
  { key: "notes", label: "Notes", rows: 3 },
];

/** Everything about the character that is not needed in a fight. */
export function BioPanel({ pc, up }: SheetProps) {
  const set = (key: keyof Pc, value: string | number) => up({ [key]: value });
  const labelClass = "block text-sm text-muted";

  return (
    <Block title="About">
      <div className="grid grid-cols-2 gap-2">
        {SHORT.map(({ key, label }) => (
          <label key={key} className={labelClass}>
            {label}
            <Input value={pc[key]} onChange={(e) => set(key, e.target.value)} />
          </label>
        ))}
        <label className={labelClass}>
          Armor class
          <NumberField label="Armor class" min={0} value={pc.ac} onChange={(value) => set("ac", value)} />
        </label>
        <label className={labelClass}>
          Level
          <NumberField label="Level" min={1} max={20} value={pc.level} onChange={(value) => set("level", value)} />
        </label>
        <label className={labelClass}>
          XP
          <NumberField label="XP" min={0} value={pc.experiencePoints} onChange={(value) => set("experiencePoints", value)} />
        </label>
      </div>
      <div className="mt-3 space-y-2">
        {LONG.map(({ key, label, rows }) => (
          <label key={key} className={labelClass}>
            {label}
            <Textarea rows={rows} value={pc[key]} onChange={(e) => set(key, e.target.value)} />
          </label>
        ))}
      </div>
    </Block>
  );
}
