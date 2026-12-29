"use client";

import { useMemo, useState } from "react";
import { Dices } from "lucide-react";
import type { Monster } from "../lib/models/types";
import { fuzzyIncludes, parseChallenge } from "../lib/engine/selectors";
import { ParticipantAvatar } from "./ParticipantAvatar";
import { cn, Input, Select } from "./ui";

type MonsterPickerProps = {
  monsters: Monster[];
  onPickMonster: (monster: Monster) => void;
  onRollAdd?: (monster: Monster, rolledHp: number) => void;
  disabled?: boolean;
  emptyMessage?: string;
  listClassName?: string;
};

export function MonsterPicker({
  monsters,
  onPickMonster,
  onRollAdd,
  disabled = false,
  emptyMessage = "No monsters match this search.",
  listClassName = "max-h-[20rem]",
}: MonsterPickerProps) {
  const [monsterQuery, setMonsterQuery] = useState("");
  const [monsterCrFilter, setMonsterCrFilter] = useState("all");
  const [monsterTypeFilter, setMonsterTypeFilter] = useState("all");
  const [highlightedMonsterId, setHighlightedMonsterId] = useState<string | null>(null);

  const crFilterOptions = useMemo(
    () =>
      [...new Set(monsters.map((monster) => monster.challenge))].sort(
        (a, b) => parseChallenge(a) - parseChallenge(b)
      ),
    [monsters]
  );

  const typeFilterOptions = useMemo(
    () =>
      [...new Set(monsters.map((monster) => monster.type))].sort((a, b) =>
        a.localeCompare(b)
      ),
    [monsters]
  );

  const filteredMonsters = useMemo(() => {
    return monsters.filter((monster) => {
      const queryMatch =
        !monsterQuery ||
        fuzzyIncludes(monsterQuery, monster.name) ||
        fuzzyIncludes(monsterQuery, `${monster.type} ${monster.size}`);
      const crMatch =
        monsterCrFilter === "all" || monster.challenge === monsterCrFilter;
      const typeMatch =
        monsterTypeFilter === "all" || monster.type === monsterTypeFilter;
      return queryMatch && crMatch && typeMatch;
    });
  }, [monsterCrFilter, monsterQuery, monsterTypeFilter, monsters]);

  const effectiveHighlightedMonsterId =
    filteredMonsters.find((monster) => monster.id === highlightedMonsterId)?.id ??
    filteredMonsters[0]?.id ??
    null;

  return (
    <div className="@container space-y-2">
      <div className="grid grid-cols-2 gap-2 @lg:grid-cols-[1.4fr_1fr_1fr]">
        <Input
          placeholder="Search monsters"
          aria-label="Search monsters"
          className="col-span-2 @lg:col-span-1"
          value={monsterQuery}
          disabled={disabled}
          onChange={(event) => setMonsterQuery(event.target.value)}
          onKeyDown={(event) => {
            if (disabled) {
              return;
            }
            if (
              event.key === "ArrowDown" ||
              event.key === "ArrowUp" ||
              event.key === "ArrowRight" ||
              event.key === "ArrowLeft"
            ) {
              if (!filteredMonsters.length) {
                return;
              }
              event.preventDefault();
              const currentIndex = filteredMonsters.findIndex(
                (monster) => monster.id === effectiveHighlightedMonsterId
              );
              const safeIndex = currentIndex < 0 ? 0 : currentIndex;
              const delta =
                event.key === "ArrowDown" || event.key === "ArrowRight" ? 1 : -1;
              const nextIndex =
                (safeIndex + delta + filteredMonsters.length) % filteredMonsters.length;
              setHighlightedMonsterId(filteredMonsters[nextIndex].id);
              return;
            }
            if (event.key !== "Enter") {
              return;
            }
            const highlighted =
              filteredMonsters.find(
                (monster) => monster.id === effectiveHighlightedMonsterId
              ) ?? filteredMonsters[0];
            if (!highlighted) {
              return;
            }
            event.preventDefault();
            onPickMonster(highlighted);
          }}
        />
        <Select
          aria-label="Challenge"
          value={monsterCrFilter}
          disabled={disabled}
          onChange={(event) => setMonsterCrFilter(event.target.value)}
        >
          <option value="all">All CR</option>
          {crFilterOptions.map((cr) => (
            <option key={cr} value={cr}>
              CR {cr}
            </option>
          ))}
        </Select>
        <Select
          aria-label="Type"
          value={monsterTypeFilter}
          disabled={disabled}
          onChange={(event) => setMonsterTypeFilter(event.target.value)}
        >
          <option value="all">All Types</option>
          {typeFilterOptions.map((type) => (
            <option key={type} value={type}>
              {type}
            </option>
          ))}
        </Select>
      </div>

      <div className="flex items-center justify-between text-xs text-muted">
        <span>
          Showing {filteredMonsters.length} of {monsters.length}
        </span>
      </div>

      <div className={`${listClassName} overflow-auto pr-1`}>
        {!!filteredMonsters.length ? (
          <ul className="space-y-1">
            {filteredMonsters.map((monster) => (
              <li
                key={monster.id}
                onMouseEnter={() => setHighlightedMonsterId(monster.id)}
                className={cn(
                  "flex items-center gap-1 rounded-lg border transition",
                  effectiveHighlightedMonsterId === monster.id
                    ? "border-accent bg-surface-strong"
                    : "border-line bg-surface"
                )}
              >
                <button
                  type="button"
                  className="flex min-h-11 min-w-0 flex-1 items-center gap-2.5 px-2.5 py-1.5 text-left"
                  onClick={() => onPickMonster(monster)}
                  disabled={disabled}
                >
                  <ParticipantAvatar name={monster.name} visual={monster.visual} size="sm" />
                  <span className="flex min-w-0 flex-1 flex-col @lg:flex-row @lg:items-center @lg:gap-2.5">
                    <span className="min-w-0 @lg:flex-1">
                      <span className="block truncate text-sm font-semibold leading-tight text-foreground">
                        {monster.name}
                      </span>
                      <span className="block truncate text-xs leading-tight text-muted">
                        {monster.size} {monster.type}
                      </span>
                    </span>
                    <span className="shrink-0 whitespace-nowrap font-mono text-xs text-foreground">
                      CR {monster.challenge} · AC {monster.ac} · HP {monster.hp}
                    </span>
                  </span>
                </button>
                {onRollAdd && !disabled && (
                  <button
                    type="button"
                    onClick={() => onRollAdd(monster, Math.round(monster.hp * (0.8 + Math.random() * 0.4)))}
                    className="flex h-11 w-9 shrink-0 items-center justify-center text-muted hover:text-accent"
                    title={`Add ${monster.name} with rolled HP`}
                    aria-label={`Add ${monster.name} with rolled HP`}
                  >
                    <Dices size={16} />
                  </button>
                )}
              </li>
            ))}
          </ul>
        ) : (
          <p className="rounded-xl border border-line bg-surface-strong px-3 py-3 text-sm text-muted">
            {emptyMessage}
          </p>
        )}
      </div>
    </div>
  );
}
