import { Box } from "lucide-react";

/** Shown in the centre until a model is loaded. */
export function ViewerEmptyState() {
  return (
    <div className="flex h-full min-h-72 flex-col items-center justify-center gap-3 bg-gradient-to-b from-sky-50 to-slate-100 p-6 text-center dark:from-slate-950 dark:to-slate-900">
      <span className="grid size-14 place-items-center rounded-2xl border bg-background shadow-sm"><Box className="size-6 text-sky-700 dark:text-sky-300" aria-hidden="true" /></span>
      <h2 className="text-lg font-semibold">Open a building model</h2>
      <p className="max-w-xs text-sm text-muted-foreground">Load your own IFC or try the all-rules house with a set of sample findings.</p>
      <a href="#model-input" className="rounded-md border bg-background px-3 py-2 text-sm font-medium shadow-sm hover:bg-accent">Choose a model</a>
    </div>
  );
}
