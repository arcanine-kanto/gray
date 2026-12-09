import type { ViewMode } from "./viewer-scene";

export function ViewerLegend({ mode, showRooms, hasFindings }: { mode: ViewMode; showRooms: boolean; hasFindings: boolean }) {
  const items = [
    ...(hasFindings ? [{ color: "bg-red-600", label: "Finding" }] : []),
    ...(mode === "compliance" ? [
      { color: "bg-green-600", label: "Within limit" },
      { color: "bg-slate-400/50", label: "Unchecked" },
    ] : []),
    ...(showRooms ? [{ color: "bg-sky-500/50", label: "Room volume" }] : []),
  ];
  if (items.length === 0) return null;
  return (
    <ul aria-label="Colour legend" className="flex flex-wrap items-center gap-2.5 text-xs text-muted-foreground">
      {items.map((item) => (
        <li key={item.label} className="flex items-center gap-1.5">
          <span className={`size-2.5 rounded-full ${item.color}`} aria-hidden="true" />
          {item.label}
        </li>
      ))}
    </ul>
  );
}
