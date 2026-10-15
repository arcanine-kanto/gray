import { Box } from "lucide-react";

/** Shown in the centre until a model is loaded. */
export function ViewerEmptyState() {
  return (
    <div className="flex h-full min-h-72 flex-col items-center justify-center gap-3 p-6 text-center">
      <Box className="size-12 text-muted-foreground" aria-hidden="true" />
      <h2 className="text-lg font-semibold">No model loaded</h2>
      <p className="max-w-sm text-sm text-muted-foreground">
        Upload an IFC building model or try the demo apartment on the left. It will be checked against building-code rules
        and any violations will be highlighted in red here.
      </p>
    </div>
  );
}
