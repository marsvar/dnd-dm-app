"use client";

import { useState } from "react";
import type { PlayerRoll } from "../lib/player/useRecordRoll";
import { DiceRoll } from "./DiceRoll";
import { Button, Input } from "./ui";

/** One d20, rolled here or with your own dice. */
export function QuickRoll({ onRecord }: { onRecord: (roll: PlayerRoll) => void }) {
  const [context, setContext] = useState("");
  const [own, setOwn] = useState("");
  const [rolled, setRolled] = useState<{ key: number; value: number } | null>(null);

  const roll = () =>
    setRolled((prev) => ({ key: (prev?.key ?? 0) + 1, value: Math.floor(Math.random() * 20) + 1 }));

  const save = (total: number, mode: PlayerRoll["mode"]) => {
    if (!(total > 0)) return;
    onRecord({ mode, context: context.trim() || "Roll", formula: "1d20", rawRolls: [total], total });
    setContext("");
    setOwn("");
    setRolled(null);
  };

  return (
    <div className="space-y-2">
      <Input
        aria-label="What the roll is for"
        placeholder="What is it for? Stealth, for example"
        value={context}
        onChange={(e) => setContext(e.target.value)}
      />
      <div className="flex min-h-14 items-center gap-2">
        {rolled ? (
          <>
            <DiceRoll key={rolled.key} dice={[{ sides: 20, value: rolled.value }]} className="shrink-0" />
            <Button className="min-h-11 flex-1" onClick={() => save(rolled.value, "digital")}>Save roll</Button>
            <Button variant="outline" className="min-h-11" onClick={roll}>Roll again</Button>
          </>
        ) : (
          <>
            <Button className="min-h-11 flex-1" onClick={roll}>Roll d20</Button>
            <span className="text-sm text-muted">or</span>
            <form
              className="flex flex-1 gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                save(Number(own), "manual");
              }}
            >
              <Input
                type="number"
                min={1}
                max={99}
                aria-label="Result of your own dice"
                placeholder="Total"
                value={own}
                onChange={(e) => setOwn(e.target.value)}
                className="min-w-0"
              />
              <Button type="submit" variant="outline" className="min-h-11" disabled={!own}>Save</Button>
            </form>
          </>
        )}
      </div>
    </div>
  );
}
