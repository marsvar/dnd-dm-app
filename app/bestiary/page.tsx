"use client";

import { useMemo, useRef, useState } from "react";
import { Plus, Upload, X } from "lucide-react";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { DETAILS_CLASS, SelectableRow, useRevealDetails } from "../components/ListWithDetails";
import { MonsterDetails } from "../components/MonsterDetails";
import { ParticipantAvatar } from "../components/ParticipantAvatar";
import { Button, Card, cn, Dialog, DialogClose, DialogContent, DialogTitle, FieldLabel, Input, PageShell, Pill, Select } from "../components/ui";
import { useAppStore } from "../lib/store/appStore";
import { parseChallenge } from "../lib/engine/selectors";
import type { Monster } from "../lib/models/types";

// ---------------------------------------------------------------------------
// MonsterImageEditor — file upload + URL fallback, matching PcDetails ImageUploader
// ---------------------------------------------------------------------------
function MonsterImageEditor({
  monster,
  onUpdate,
}: {
  monster: Monster;
  onUpdate: (updates: Partial<Monster>) => void;
}) {
  const fileRef = useRef<HTMLInputElement>(null);

  const handleFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      onUpdate({ visual: { fallback: "initials", imageUrl: reader.result as string } });
    };
    reader.readAsDataURL(file);
    e.target.value = "";
  };

  const currentUrl = monster.visual?.imageUrl;
  const isDataUrl = currentUrl?.startsWith("data:");

  return (
    <div>
      <FieldLabel>Image</FieldLabel>

      {currentUrl ? (
        <div className="mt-1.5 flex items-start gap-3">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={currentUrl}
            alt={monster.name}
            className="h-16 w-16 rounded-xl border border-line object-cover shrink-0"
          />
          <div className="flex flex-col gap-2">
            <button
              type="button"
              onClick={() => onUpdate({ visual: { fallback: "initials", imageUrl: undefined } })}
              className="flex items-center gap-1 text-xs text-muted hover:text-foreground"
            >
              <X className="h-3 w-3" /> Remove
            </button>
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="text-xs text-accent hover:underline text-left"
            >
              Replace from file…
            </button>
            {isDataUrl && (
              <span className="text-[0.6rem] text-muted/60">Stored locally (base64)</span>
            )}
          </div>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => fileRef.current?.click()}
          className="mt-1.5 flex w-full flex-col items-center justify-center gap-1.5 rounded-xl border-2 border-dashed border-line bg-surface p-4 text-center transition hover:border-accent/50 hover:bg-surface-strong"
        >
          <Upload className="h-4 w-4 text-muted" />
          <span className="text-xs text-muted">Upload image</span>
        </button>
      )}

      <input ref={fileRef} type="file" accept="image/*" className="sr-only" onChange={handleFile} />

      {/* URL input — shown when no data-url image is set */}
      {!isDataUrl && (
        <div className="mt-2 flex items-center gap-2">
          <span className="shrink-0 text-xs text-muted">or URL:</span>
          <Input
            type="url"
            placeholder="https://…"
            value={isDataUrl ? "" : (currentUrl ?? "")}
            onChange={(e) =>
              onUpdate({
                visual: { fallback: "initials", imageUrl: e.target.value.trim() || undefined },
              })
            }
            className="text-xs"
          />
        </div>
      )}
    </div>
  );
}

const EMPTY_FORM = {
  name: "",
  type: "Humanoid",
  size: "Medium",
  alignment: "Unaligned",
  ac: "",
  hp: "",
  speed: "30 ft.",
  challenge: "1/2",
};

export default function BestiaryPage() {
  const { state, addMonster, updateMonster, removeMonster } = useAppStore();
  const [query, setQuery] = useState("");
  const [crFilter, setCrFilter] = useState("all");
  const [typeFilter, setTypeFilter] = useState("all");

  const crOptions = useMemo(
    () =>
      [...new Set(state.monsters.map((m) => m.challenge))]
        .sort((a, b) => parseChallenge(a) - parseChallenge(b)),
    [state.monsters]
  );
  const typeOptions = useMemo(
    () => [...new Set(state.monsters.map((m) => m.type))].sort(),
    [state.monsters]
  );
  const [form, setForm] = useState(EMPTY_FORM);
  const [isAddOpen, setIsAddOpen] = useState(false);
  const [isRemoveOpen, setIsRemoveOpen] = useState(false);
  const [pickedId, setPickedId] = useState<string | null>(null);
  const { detailsRef, reveal } = useRevealDetails();

  const monsters = useMemo(() => {
    const lowered = query.trim().toLowerCase();
    return state.monsters.filter((monster) => {
      const queryMatch = !lowered || monster.name.toLowerCase().includes(lowered);
      const crMatch = crFilter === "all" || monster.challenge === crFilter;
      const typeMatch = typeFilter === "all" || monster.type === typeFilter;
      return queryMatch && crMatch && typeMatch;
    });
  }, [query, crFilter, typeFilter, state.monsters]);

  const handleAdd = () => {
    if (!form.name.trim()) {
      return;
    }
    addMonster({
      name: form.name.trim(),
      type: form.type.trim(),
      size: form.size.trim(),
      alignment: form.alignment.trim(),
      ac: Number(form.ac) || 10,
      hp: Number(form.hp) || 5,
      speed: form.speed.trim(),
      challenge: form.challenge.trim(),
      abilities: { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 },
      traits: [],
      actions: [],
      visual: { fallback: "initials" },
    });
    setForm(EMPTY_FORM);
    setIsAddOpen(false);
  };

  // A monster that is gone or filtered out falls back to the first in the list.
  const selected = monsters.find((m) => m.id === pickedId) ?? monsters[0] ?? null;

  return (
    <PageShell className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="mr-auto text-2xl font-semibold">Bestiary</h1>
        <Button onClick={() => setIsAddOpen(true)}>
          <Plus size={14} aria-hidden />
          <span className="ml-1.5">Add monster</span>
        </Button>
      </div>

      <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-2">
        <Card>
          <div className="mb-3 grid grid-cols-2 gap-2 sm:grid-cols-[1fr_7rem_10rem]">
            <Input
              aria-label="Search monsters"
              placeholder="Search monsters"
              className="max-sm:col-span-2"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            <Select aria-label="Challenge" value={crFilter} onChange={(e) => setCrFilter(e.target.value)}>
              <option value="all">All CR</option>
              {crOptions.map((cr) => <option key={cr} value={cr}>CR {cr}</option>)}
            </Select>
            <Select aria-label="Type" value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)}>
              <option value="all">All types</option>
              {typeOptions.map((t) => <option key={t} value={t}>{t}</option>)}
            </Select>
          </div>
          {monsters.length === 0 ? (
            <p className="py-3 text-sm text-muted">No monsters match your search.</p>
          ) : (
            <ul className="-mx-2 space-y-0.5 max-xl:max-h-[45dvh] max-xl:overflow-y-auto">
              {monsters.map((m) => (
                <li key={m.id}>
                  <SelectableRow
                    isSelected={m.id === selected?.id}
                    onSelect={() => {
                      setPickedId(m.id);
                      reveal();
                    }}
                  >
                    <span className="flex min-h-12 items-center gap-3 px-2 py-1">
                      <ParticipantAvatar name={m.name} visual={m.visual} size="sm" />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-base font-bold leading-tight">{m.name}</span>
                        <span className="block truncate text-sm text-muted">
                          {m.size} {m.type}{m.source === "Custom" && ", your own"}
                        </span>
                      </span>
                      <Stat label="CR" value={m.challenge} />
                      <Stat label="AC" value={m.ac} />
                      <Stat label="HP" value={m.hp} />
                    </span>
                  </SelectableRow>
                </li>
              ))}
            </ul>
          )}
        </Card>

        {selected && (
          <div
            ref={detailsRef}
            className={cn(
              DETAILS_CLASS,
              "xl:sticky xl:top-[calc(var(--bar-height)+1.25rem)] xl:max-h-[calc(100dvh-var(--bar-height)-2.5rem)] xl:overflow-y-auto"
            )}
          >
            <Card className="space-y-4">
              <MonsterDetails monster={selected}>
                {selected.source === "Custom" ? (
                  <Button variant="outline" onClick={() => setIsRemoveOpen(true)}>Delete</Button>
                ) : (
                  <Pill label="SRD" />
                )}
              </MonsterDetails>
              {selected.source === "Custom" && (
                <MonsterImageEditor
                  key={selected.id}
                  monster={selected}
                  onUpdate={(updates) => updateMonster(selected.id, updates)}
                />
              )}
            </Card>
          </div>
        )}
      </div>

      <Dialog open={isAddOpen} onOpenChange={setIsAddOpen}>
        <DialogContent aria-describedby={undefined}>
          <DialogTitle>Add monster</DialogTitle>
          <div className="mt-3 space-y-4">
          <div>
            <p className="mb-1 text-sm font-bold">Identity</p>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {(
                [
                  { key: "name", label: "Name *" },
                  { key: "type", label: "Type" },
                  { key: "size", label: "Size" },
                  { key: "alignment", label: "Alignment" },
                ] as { key: keyof typeof EMPTY_FORM; label: string }[]
              ).map(({ key, label }) => (
                <label key={key} className="flex flex-col gap-1">
                  <span className="text-xs text-muted">{label}</span>
                  <Input
                    value={form[key]}
                    onChange={(e) => setForm((f) => ({ ...f, [key]: e.target.value }))}
                    onKeyDown={(e) => e.key === "Enter" && handleAdd()}
                  />
                </label>
              ))}
            </div>
          </div>
          <div>
            <p className="mb-1 text-sm font-bold">Stats</p>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {(
                [
                  { key: "ac", label: "AC", type: "number" },
                  { key: "hp", label: "HP", type: "number" },
                  { key: "speed", label: "Speed" },
                  { key: "challenge", label: "Challenge" },
                ] as { key: keyof typeof EMPTY_FORM; label: string; type?: string }[]
              ).map(({ key, label, type }) => (
                <label key={key} className="flex flex-col gap-1">
                  <span className="text-xs text-muted">{label}</span>
                  <Input
                    type={type ?? "text"}
                    value={form[key]}
                    onChange={(e) => setForm((f) => ({ ...f, [key]: e.target.value }))}
                    onKeyDown={(e) => e.key === "Enter" && handleAdd()}
                  />
                </label>
              ))}
            </div>
          </div>
            <div className="flex justify-end gap-2">
              <DialogClose asChild><Button variant="outline">Cancel</Button></DialogClose>
              <Button onClick={handleAdd} disabled={!form.name.trim()}>Add monster</Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {selected && (
        <ConfirmDialog
          open={isRemoveOpen}
          onOpenChange={setIsRemoveOpen}
          title={`Delete ${selected.name}?`}
          text="The monster is removed from the bestiary. Encounters that already use it keep its hit points and armor class."
          action="Delete monster"
          onConfirm={() => removeMonster(selected.id)}
        />
      )}
    </PageShell>
  );
}

const Stat = ({ label, value }: { label: string; value: string | number }) => (
  <span className="w-9 shrink-0 text-center leading-tight">
    <span className="block text-xs text-muted">{label}</span>
    <span className="block font-mono text-base font-bold">{value}</span>
  </span>
);
