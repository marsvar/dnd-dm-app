"use client";
import { cn } from "./ui";
import type { DeathSaves } from "../lib/models/types";

interface Props {
  name: string;
  value: DeathSaves | null | undefined;
  onChange: (value: DeathSaves) => void;
}

const EMPTY: DeathSaves = { successes: 0, failures: 0, stable: false };

/** Three successes and three failures. Tapping a filled circle clears it again. */
export function DeathSaveTracker({ name, value, onChange }: Props) {
  const saves = value ?? EMPTY;

  const toggle = (field: "successes" | "failures", index: number) => {
    const next = index < saves[field] ? index : index + 1;
    onChange({
      ...saves,
      [field]: next,
      stable: field === "successes" ? next >= 3 : saves.stable,
    });
  };

  const result = saves.failures >= 3 ? "Dead" : saves.stable || saves.successes >= 3 ? "Stable" : null;

  return (
    <div
      className="flex flex-wrap items-center gap-x-3 gap-y-1"
      onClick={(e) => e.stopPropagation()}
      role="group"
      aria-label={`Death saves for ${name}`}
    >
      {(["successes", "failures"] as const).map((field) => (
        <div key={field} className="flex items-center">
          <span className="mr-1 text-xs font-semibold text-muted">
            {field === "successes" ? "Saves" : "Fails"}
          </span>
          {[0, 1, 2].map((i) => (
            <button
              key={i}
              type="button"
              onClick={() => toggle(field, i)}
              aria-pressed={saves[field] > i}
              aria-label={`Death save ${field === "successes" ? "success" : "failure"} ${i + 1} for ${name}`}
              className="flex h-9 w-7 items-center justify-center"
            >
              <span
                className={cn(
                  "size-4 rounded-full border-2",
                  field === "successes" ? "border-hp-full" : "border-hp-low",
                  saves[field] > i && (field === "successes" ? "bg-hp-full" : "bg-hp-low")
                )}
              />
            </button>
          ))}
        </div>
      ))}
      {result && (
        <span className={cn("text-sm font-bold", result === "Dead" ? "text-hp-low" : "text-hp-full")}>
          {result}
        </span>
      )}
    </div>
  );
}
