import { X } from "lucide-react";
import { Button, Input, Textarea } from "../../components/ui";
import type { Feature } from "../../lib/models/types";
import { Block, Pips, type SheetProps } from "./Block";

export function FeaturesPanel({ pc, up }: SheetProps) {
  const change = (id: string, changes: Partial<Feature>) =>
    up({ features: pc.features.map((f) => (f.id === id ? { ...f, ...changes } : f)) });

  return (
    <>
      <Block
        title="Features"
        addLabel="Add feature"
        onAdd={() => up({ features: [...pc.features, { id: `feat-${Date.now()}`, name: "", description: "" }] })}
      >
        {pc.features.length === 0 && <p className="text-muted">No features yet.</p>}
        <ul className="divide-y divide-line">
          {pc.features.map((f) => (
            <li key={f.id} className="space-y-1.5 py-2 first:pt-0 last:pb-0">
              <div className="flex gap-1.5">
                <Input
                  aria-label="Feature name"
                  placeholder="Feature"
                  value={f.name}
                  onChange={(e) => change(f.id, { name: e.target.value })}
                  className="min-w-0 font-bold"
                />
                <RemoveButton
                  name={f.name || "feature"}
                  onClick={() => up({ features: pc.features.filter((other) => other.id !== f.id) })}
                />
              </div>
              <Textarea
                rows={2}
                aria-label={`What ${f.name || "the feature"} does`}
                placeholder="What it does"
                value={f.description}
                onChange={(e) => change(f.id, { description: e.target.value })}
              />
              {f.maxUses !== undefined && (
                <div className="flex items-center gap-2 text-sm text-muted">
                  Used
                  <Pips
                    label={`Use of ${f.name}`}
                    total={f.maxUses}
                    filled={(i) => i < (f.uses ?? 0)}
                    onPick={(i) => change(f.id, { uses: i < (f.uses ?? 0) ? i : i + 1 })}
                  />
                  {f.recharge && `Back after: ${f.recharge}`}
                </div>
              )}
            </li>
          ))}
        </ul>
      </Block>

      <Block title="Class resources" addLabel="Add resource" onAdd={() => up({ resources: [...pc.resources, ""] })}>
        {pc.resources.length === 0 && <p className="text-muted">Ki, rage, sorcery points and the like.</p>}
        <ul className="space-y-1.5">
          {pc.resources.map((r, i) => (
            <li key={i} className="flex gap-1.5">
              <Input
                aria-label={`Resource ${i + 1}`}
                value={r}
                onChange={(e) => up({ resources: pc.resources.map((other, j) => (j === i ? e.target.value : other)) })}
                className="min-w-0"
              />
              <RemoveButton
                name={r || "resource"}
                onClick={() => up({ resources: pc.resources.filter((_, j) => j !== i) })}
              />
            </li>
          ))}
        </ul>
      </Block>
    </>
  );
}

const RemoveButton = ({ name, onClick }: { name: string; onClick: () => void }) => (
  <Button variant="ghost" className="shrink-0 px-2" aria-label={`Remove ${name}`} title="Remove" onClick={onClick}>
    <X size={16} aria-hidden />
  </Button>
);
