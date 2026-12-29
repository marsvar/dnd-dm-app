"use client";

import { useState } from "react";
import { Plus } from "lucide-react";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { ExportMenu } from "../components/ExportMenu";
import { DETAILS_CLASS, SelectableRow, useRevealDetails } from "../components/ListWithDetails";
import { Button, Card, Input, PageShell, Textarea } from "../components/ui";
import { downloadFile } from "../lib/export/download";
import { notesToJSON, notesToMarkdown, slugify } from "../lib/export/formatters";
import type { Note } from "../lib/models/types";
import { useAppStore } from "../lib/store/appStore";

type Draft = Pick<Note, "title" | "body" | "tags">;

export default function NotesPage() {
  const { state, addNote, updateNote, removeNote } = useAppStore();
  const [query, setQuery] = useState("");
  const [pickedId, setPickedId] = useState<string | null>(null);
  const [newCount, setNewCount] = useState(0);
  const [isRemoveOpen, setIsRemoveOpen] = useState(false);
  const { detailsRef, reveal } = useRevealDetails();

  const activeCampaignId = state.activeCampaignId;
  const campaignName =
    state.campaigns.find((c) => c.id === activeCampaignId)?.name ?? "all-campaigns";
  const visibleNotes = activeCampaignId
    ? state.notes.filter((n) => n.campaignId === activeCampaignId)
    : state.notes;

  const wanted = query.trim().toLowerCase();
  const found = visibleNotes
    .filter((n) => !wanted || [n.title, n.body, ...n.tags].some((t) => t.toLowerCase().includes(wanted)))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const selected = visibleNotes.find((n) => n.id === pickedId) ?? null;

  const open = (id: string | null) => {
    setPickedId(id);
    reveal();
  };

  return (
    <PageShell className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="mr-auto text-2xl font-semibold">Notes</h1>
        <ExportMenu
          disabled={!activeCampaignId}
          onMarkdown={() => {
            const date = new Date().toISOString().slice(0, 10);
            downloadFile(
              notesToMarkdown(visibleNotes, campaignName),
              `${slugify(campaignName)}-notes-${date}.md`,
              "text/markdown"
            );
          }}
          onJSON={() => {
            const date = new Date().toISOString().slice(0, 10);
            downloadFile(
              notesToJSON(visibleNotes),
              `${slugify(campaignName)}-notes-${date}.json`,
              "application/json"
            );
          }}
        />
        <Button onClick={() => open(null)}>
          <Plus size={14} aria-hidden />
          <span className="ml-1.5">New note</span>
        </Button>
      </div>

      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[20rem_minmax(0,1fr)] xl:grid-cols-[26rem_minmax(0,1fr)]">
        <Card>
          <Input
            aria-label="Search notes"
            placeholder="Search notes and tags"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="mb-3"
          />
          {found.length === 0 ? (
            <p className="py-2 text-sm text-muted">
              {wanted ? "No notes match your search." : "No notes yet."}
            </p>
          ) : (
            <ul className="-mx-2 -mb-1 space-y-0.5">
              {found.map((n) => (
                <li key={n.id}>
                  <SelectableRow isSelected={n.id === selected?.id} onSelect={() => open(n.id)}>
                    <span className="block px-2 py-2">
                      <span className="flex items-baseline gap-2">
                        <span className="min-w-0 flex-1 truncate text-base font-bold leading-tight">{n.title}</span>
                        <span className="shrink-0 text-sm text-muted">
                          {new Date(n.createdAt).toLocaleDateString()}
                        </span>
                      </span>
                      <span className="line-clamp-2 text-sm text-muted">{n.body}</span>
                      {n.tags.length > 0 && (
                        <span className="mt-1 block truncate text-sm text-accent">
                          {n.tags.map((t) => `#${t}`).join(" ")}
                        </span>
                      )}
                    </span>
                  </SelectableRow>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <div ref={detailsRef} className={DETAILS_CLASS}>
          <Card>
            {selected ? (
              <NoteForm
                key={selected.id}
                note={selected}
                onChange={(changes) => updateNote(selected.id, changes)}
                onDelete={() => setIsRemoveOpen(true)}
              />
            ) : (
              <NoteForm
                key={`new-${newCount}`}
                onSave={(draft) => {
                  addNote({ ...draft, ...(activeCampaignId ? { campaignId: activeCampaignId } : {}) });
                  setNewCount((n) => n + 1);
                }}
              />
            )}
          </Card>
        </div>
      </div>

      {selected && (
        <ConfirmDialog
          open={isRemoveOpen}
          onOpenChange={setIsRemoveOpen}
          title={`Delete ${selected.title}?`}
          text="The note is deleted. There is no undo."
          action="Delete note"
          onConfirm={() => removeNote(selected.id)}
        />
      )}
    </PageShell>
  );
}

const toTags = (text: string) => text.split(",").map((t) => t.trim()).filter(Boolean);

/** A saved note is changed as you type. A new one is saved with the button. */
function NoteForm({
  note, onChange, onDelete, onSave,
}: {
  note?: Note;
  onChange?: (changes: Partial<Draft>) => void;
  onDelete?: () => void;
  onSave?: (draft: Draft) => void;
}) {
  const [title, setTitle] = useState(note?.title ?? "");
  const [body, setBody] = useState(note?.body ?? "");
  const [tags, setTags] = useState(note?.tags.join(", ") ?? "");
  const save = () => {
    if (title.trim()) onSave?.({ title: title.trim(), body: body.trim(), tags: toTags(tags) });
  };

  return (
    <form
      aria-label={note ? "Edit note" : "New note"}
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
    >
      <label className="block">
        <span className="text-xs text-muted">Title</span>
        <Input
          value={title}
          onChange={(e) => {
            setTitle(e.target.value);
            if (e.target.value.trim()) onChange?.({ title: e.target.value.trim() });
          }}
          onBlur={() => note && !title.trim() && setTitle(note.title)}
          className="text-base font-bold"
        />
      </label>
      <label className="block">
        <span className="text-xs text-muted">Text</span>
        <Textarea
          rows={14}
          value={body}
          onChange={(e) => {
            setBody(e.target.value);
            onChange?.({ body: e.target.value });
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) save();
          }}
          className="text-base leading-relaxed"
        />
      </label>
      <label className="block">
        <span className="text-xs text-muted">Tags, with commas between</span>
        <Input
          value={tags}
          onChange={(e) => {
            setTags(e.target.value);
            onChange?.({ tags: toTags(e.target.value) });
          }}
        />
      </label>
      <div className="flex items-center justify-end gap-3">
        {note ? (
          <>
            <span className="mr-auto text-sm text-muted">Changes are saved as you type.</span>
            <Button type="button" variant="outline" onClick={onDelete}>Delete</Button>
          </>
        ) : (
          <Button type="submit" disabled={!title.trim()}>Save note</Button>
        )}
      </div>
    </form>
  );
}
