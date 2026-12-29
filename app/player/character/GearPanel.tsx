import { X } from "lucide-react";
import { Button, Input } from "../../components/ui";
import type { Pc, Weapon } from "../../lib/models/types";
import { Block, NumberField, type SheetProps } from "./Block";

const COINS: { key: keyof Pc["currency"]; label: string; name: string }[] = [
  { key: "cp", label: "CP", name: "Copper" },
  { key: "sp", label: "SP", name: "Silver" },
  { key: "ep", label: "EP", name: "Electrum" },
  { key: "gp", label: "GP", name: "Gold" },
  { key: "pp", label: "PP", name: "Platinum" },
];

export function WeaponsPanel({ pc, up }: SheetProps) {
  const change = (id: string, changes: Partial<Weapon>) =>
    up({ weapons: pc.weapons.map((w) => (w.id === id ? { ...w, ...changes } : w)) });

  const add = () =>
    up({
      weapons: [
        ...pc.weapons,
        {
          id: `weapon-${Date.now()}`, name: "", attackBonus: 0, damageDice: "1d6", damageBonus: 0,
          damageType: "", range: "5 ft.", notes: "",
        },
      ],
    });

  return (
    <Block title="Weapons" addLabel="Add weapon" onAdd={add}>
      {pc.weapons.length === 0 && <p className="text-muted">No weapons yet.</p>}
      <ul className="divide-y divide-line">
        {pc.weapons.map((w) => {
          const name = w.name || "weapon";
          return (
            <li key={w.id} className="space-y-1.5 py-2 first:pt-0 last:pb-0">
              <div className="flex gap-1.5">
                <Input
                  aria-label="Weapon name"
                  placeholder="Weapon"
                  value={w.name}
                  onChange={(e) => change(w.id, { name: e.target.value })}
                  className="min-w-0 font-bold"
                />
                <Button
                  variant="ghost"
                  className="shrink-0 px-2"
                  aria-label={`Remove ${name}`}
                  title="Remove"
                  onClick={() => up({ weapons: pc.weapons.filter((other) => other.id !== w.id) })}
                >
                  <X size={16} aria-hidden />
                </Button>
              </div>
              <div className="flex flex-wrap items-center gap-1.5 text-sm text-muted">
                <span>To hit</span>
                <NumberField label={`Attack bonus of ${name}`} value={w.attackBonus} onChange={(attackBonus) => change(w.id, { attackBonus })} className="w-12" />
                <span className="ml-1">Damage</span>
                <Input
                  aria-label={`Damage dice of ${name}`}
                  placeholder="1d6"
                  value={w.damageDice}
                  onChange={(e) => change(w.id, { damageDice: e.target.value })}
                  className="w-20 px-1 text-center font-mono"
                />
                <span>+</span>
                <NumberField label={`Damage bonus of ${name}`} value={w.damageBonus} onChange={(damageBonus) => change(w.id, { damageBonus })} className="w-12" />
                <Input
                  aria-label={`Damage type of ${name}`}
                  placeholder="slashing"
                  value={w.damageType}
                  onChange={(e) => change(w.id, { damageType: e.target.value })}
                  className="min-w-0 flex-1 basis-24"
                />
              </div>
              <div className="flex gap-1.5">
                <Input
                  aria-label={`Range of ${name}`}
                  placeholder="5 ft."
                  value={w.range}
                  onChange={(e) => change(w.id, { range: e.target.value })}
                  className="w-24 shrink-0"
                />
                <Input
                  aria-label={`Notes on ${name}`}
                  placeholder="Notes"
                  value={w.notes}
                  onChange={(e) => change(w.id, { notes: e.target.value })}
                  className="min-w-0"
                />
              </div>
            </li>
          );
        })}
      </ul>
    </Block>
  );
}

export function CoinsPanel({ pc, up }: SheetProps) {
  return (
    <Block title="Coins">
      <div className="grid grid-cols-5 gap-1.5">
        {COINS.map(({ key, label, name }) => (
          <div key={key} className="text-center">
            <NumberField
              label={name}
              min={0}
              value={pc.currency[key]}
              onChange={(value) => up({ currency: { ...pc.currency, [key]: value } })}
            />
            <span className="text-sm font-bold text-muted" aria-hidden>{label}</span>
          </div>
        ))}
      </div>
    </Block>
  );
}
