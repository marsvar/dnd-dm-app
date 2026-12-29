import type { ReactNode } from "react";
import { Plus } from "lucide-react";
import { Button, Card, Input, cn } from "../../components/ui";
import type { Pc } from "../../lib/models/types";

export type SheetProps = { pc: Pc; up: (changes: Partial<Pc>) => void };

/** One part of the sheet: a heading, maybe a way to add a line, and the content. */
export function Block({
  title, addLabel, onAdd, children,
}: {
  title: string;
  addLabel?: string;
  onAdd?: () => void;
  children: ReactNode;
}) {
  return (
    <Card>
      <div className="mb-2 flex min-h-8 items-center justify-between gap-2">
        <h2 className="text-lg font-semibold">{title}</h2>
        {onAdd && (
          <Button variant="outline" className="px-3 py-1" onClick={onAdd}>
            <Plus size={14} aria-hidden />
            <span className="ml-1">{addLabel}</span>
          </Button>
        )}
      </div>
      {children}
    </Card>
  );
}

/** A number that is typed straight into the sheet. */
export function NumberField({
  label, value, onChange, className, ...limits
}: {
  label: string;
  value: number;
  onChange: (value: number) => void;
  className?: string;
  min?: number;
  max?: number;
}) {
  return (
    <Input
      type="number"
      aria-label={label}
      value={value}
      onChange={(e) => onChange(Number(e.target.value))}
      className={cn("px-1 text-center font-mono", className)}
      {...limits}
    />
  );
}

/** Circles for things that are used up: spell slots and features with a number of uses. */
export function Pips({
  label, total, filled, onPick,
}: {
  label: string;
  total: number;
  filled: (index: number) => boolean;
  onPick: (index: number) => void;
}) {
  return (
    <span className="flex flex-wrap" role="group" aria-label={label}>
      {Array.from({ length: total }, (_, i) => (
        <button
          key={i}
          type="button"
          aria-pressed={filled(i)}
          aria-label={`${label} ${i + 1}`}
          onClick={() => onPick(i)}
          className="flex h-9 w-8 items-center justify-center"
        >
          <span className={cn("size-5 rounded-full border-2 border-accent", filled(i) && "bg-accent")} />
        </button>
      ))}
    </span>
  );
}
