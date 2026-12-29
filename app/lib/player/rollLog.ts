export const rollLogText = (name: string, total: number, label: string) =>
  `${name} rolled ${total}${label !== "Roll" ? ` — ${label}` : ""}`;
