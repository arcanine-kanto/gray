import type { ViewMode } from "./viewer-scene";

/** Explains the viewer colours. Swatches are paired with words, and violations also carry a dark outline and a number in the 3D view. */
export function ViewerLegend({ mode }: { mode: ViewMode }) {
  const items =
    mode === "design"
      ? [
          { color: "bg-red-600", label: "Flaw (numbered pin, dark outline)" },
          { color: "bg-slate-400", label: "Everything else: the model's own colours" },
        ]
      : [
          { color: "bg-red-600", label: "Violation (numbered pin, dark outline)" },
          { color: "bg-green-600", label: "Checked, passes" },
          { color: "bg-slate-400/40 ring-1 ring-slate-400", label: "Not checked" },
        ];
  return (
    <ul aria-label="Colour legend" className="absolute bottom-3 left-3 space-y-1 rounded-md border bg-background/90 p-2 text-xs shadow-sm">
      {items.map((item) => (
        <li key={item.label} className="flex items-center gap-2">
          <span className={`size-3 rounded-sm ${item.color}`} aria-hidden="true" />
          {item.label}
        </li>
      ))}
    </ul>
  );
}
