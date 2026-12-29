"use client";

import { useEffect, useRef, useState } from "react";
import { apply, facesOf, orientation } from "../lib/dice/polyhedra";
import type { RolledDie } from "../lib/engine/attacks";
import { cn } from "./ui";

const ROLL_MS = 900;
const STAGGER_MS = 70;
/** Past this many dice, only the first ones are drawn and the rest are listed as numbers. */
const MAX_DRAWN = 12;

interface Props {
  dice: RolledDie[];
  /** Index of a die that does not count, such as the lower d20 with advantage. */
  droppedIndex?: number;
  size?: number;
  onSettled?: () => void;
  className?: string;
}

/** Rolls the dice once when mounted. Give it a new `key` to roll again. */
export function DiceRoll({ dice, droppedIndex, size = 56, onSettled, className }: Props) {
  const [elapsed, setElapsed] = useState(0);
  const settled = useRef(onSettled);
  useEffect(() => {
    settled.current = onSettled;
  });

  const drawn = dice.slice(0, MAX_DRAWN);
  const total = ROLL_MS + STAGGER_MS * (drawn.length - 1);

  useEffect(() => {
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const start = performance.now();
    let frame = requestAnimationFrame(function tick(now) {
      const t = still ? total : Math.min(total, Math.max(0, now - start));
      setElapsed(t);
      if (t < total) frame = requestAnimationFrame(tick);
      else settled.current?.();
    });
    return () => cancelAnimationFrame(frame);
  }, [total]);

  const isDone = elapsed >= total;
  const label = dice.map((d) => `d${d.sides}: ${d.value}`).join(", ");

  return (
    <div
      role="img"
      aria-label={isDone ? label : "Rolling dice"}
      className={cn("flex flex-wrap items-center gap-1", className)}
    >
      {drawn.map((die, i) => {
        const progress = Math.min(1, Math.max(0, (elapsed - i * STAGGER_MS) / ROLL_MS));
        return (
          <DieFigure
            key={i}
            die={die}
            progress={progress}
            seed={i * 5 + die.value + die.sides}
            size={size}
            isDropped={isDone && i === droppedIndex}
          />
        );
      })}
      {isDone && dice.length > MAX_DRAWN && (
        <span className="font-mono text-sm text-muted">
          + {dice.slice(MAX_DRAWN).map((d) => d.value).join(", ")}
        </span>
      )}
    </div>
  );
}

function DieFigure({
  die, progress, seed, size, isDropped,
}: {
  die: RolledDie;
  progress: number;
  seed: number;
  size: number;
  isDropped: boolean;
}) {
  const faces = facesOf(die.sides);
  // d100 and other dice without a shape of their own show the value on whatever face lands.
  const landing = die.sides === faces.length ? die.value - 1 : 0;
  const numberOn = (i: number) => (i === landing ? die.value : i + 1);
  const turn = orientation(faces[landing], progress, seed);

  const left = (1 - progress) ** 2;
  const hop = Math.abs(Math.sin(progress * Math.PI * 2.5)) * left;
  const fontSize = { 4: 0.62, 6: 0.85, 8: 0.6, 10: 0.52, 12: 0.55 }[die.sides] ?? 0.4;

  return (
    <svg
      viewBox="-1.1 -1.1 2.2 2.2"
      width={size}
      height={size}
      aria-hidden
      className="overflow-visible"
      style={{
        transform: `translate(${-left * 40}px, ${-hop * 26}px)`,
        opacity: isDropped ? 0.35 : 1,
      }}
    >
      {faces.map((face, i) => {
        const normal = apply(turn, face.normal);
        if (normal[2] <= 0.02) return null;
        const points = face.points.map((p) => {
          const [x, y] = apply(turn, p);
          return `${x.toFixed(3)},${(-y).toFixed(3)}`;
        });
        const [cx, cy] = apply(turn, face.center);
        const right = apply(turn, face.right);
        const up = apply(turn, face.up);
        // Light from the upper left. Faces turned away from it get darker.
        const light = Math.max(0, normal[0] * -0.35 + normal[1] * 0.45 + normal[2] * 0.82);
        const n = numberOn(i);
        return (
          <g key={i}>
            <polygon
              points={points.join(" ")}
              strokeWidth={0.03}
              strokeLinejoin="round"
              style={{
                fill: `color-mix(in srgb, var(--die-face) ${Math.round(45 + light * 55)}%, var(--die-shade))`,
                stroke: "var(--die-edge)",
              }}
            />
            {normal[2] > 0.25 && (
              <text
                transform={`matrix(${right[0]} ${-right[1]} ${-up[0]} ${up[1]} ${cx} ${-cy})`}
                textAnchor="middle"
                dominantBaseline="central"
                fontSize={n > 99 ? fontSize * 0.75 : fontSize}
                fontWeight={700}
                textDecoration={die.sides > 8 && (n === 6 || n === 9) ? "underline" : undefined}
                style={{ fill: "var(--die-number)", fontFamily: "var(--font-mono)" }}
              >
                {n}
              </text>
            )}
          </g>
        );
      })}
    </svg>
  );
}
