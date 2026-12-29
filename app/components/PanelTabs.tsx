import { cn } from "./ui";

/** Tabs that take turns in one place. Hide them with a class where everything fits at once. */
export function PanelTabs<T extends string>({
  tabs, open, onOpen, className,
}: {
  tabs: { id: T; label: string }[];
  open: T;
  onOpen: (id: T) => void;
  className?: string;
}) {
  return (
    <div className={cn("flex gap-0.5", className)}>
      {tabs.map(({ id, label }) => (
        <button
          key={id}
          type="button"
          aria-pressed={open === id}
          onClick={() => onOpen(id)}
          className={cn(
            "min-h-11 min-w-0 flex-1 truncate rounded-md px-1 text-[0.9375rem] font-bold",
            open === id ? "bg-accent text-[color:var(--on-accent)]" : "bg-surface-raised text-muted"
          )}
        >
          {label}
        </button>
      ))}
    </div>
  );
}
