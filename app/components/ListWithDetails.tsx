"use client";

import { useRef, type ReactNode } from "react";
import { cn } from "./ui";

/** Scrolls the details into view on narrow screens, where they are below the list. */
export function useRevealDetails() {
  const detailsRef = useRef<HTMLDivElement>(null);
  const reveal = () => {
    requestAnimationFrame(() => {
      const details = detailsRef.current;
      if (details && details.getBoundingClientRect().top > window.innerHeight / 2) {
        details.scrollIntoView({ block: "start" });
      }
    });
  };
  return { detailsRef, reveal };
}

/** Keeps the details clear of the bar on top when they are scrolled to. */
export const DETAILS_CLASS = "min-w-0 scroll-mt-[calc(var(--bar-height)+0.75rem)]";

/** One line in a list where a click shows the details beside it. */
export function SelectableRow({
  isSelected, onSelect, children,
}: {
  isSelected: boolean;
  onSelect: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={isSelected}
      onClick={onSelect}
      className={cn(
        "block w-full rounded-lg text-left",
        isSelected
          ? "bg-surface-strong shadow-[inset_0_0_0_2px_var(--accent)]"
          : "hover:bg-surface-strong"
      )}
    >
      {children}
    </button>
  );
}
