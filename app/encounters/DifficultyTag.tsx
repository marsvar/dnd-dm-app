import { cn } from "../components/ui";
import type { EncounterDifficulty } from "../lib/engine/selectors";

const TONES: Record<EncounterDifficulty, string> = {
  "No Party": "bg-surface-strong text-muted",
  Trivial: "bg-surface-strong text-muted",
  Easy: "bg-diff-easy-bg text-diff-easy",
  Medium: "bg-diff-medium-bg text-diff-medium",
  Hard: "bg-diff-hard-bg text-diff-hard",
  Deadly: "bg-diff-deadly-bg text-diff-deadly",
};

export const DifficultyTag = ({ difficulty }: { difficulty: EncounterDifficulty }) => (
  <span className={cn("shrink-0 rounded-md px-1.5 text-sm font-bold leading-snug", TONES[difficulty])}>
    {difficulty === "No Party" ? "No party" : difficulty}
  </span>
);
