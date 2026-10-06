import type { LoadedIfc } from "@/lib/ifc/load-ifc";
import { ModelSummary } from "./model-summary";

/** Right-hand panel. Phase 2 shows facts about the loaded model; Phase 5 adds the violations table and details. */
export function ResultsPanel({ result }: { result: LoadedIfc | null }) {
  if (!result) {
    return (
      <p className="text-sm text-muted-foreground">
        No results yet. Once a model is loaded and checked, each violation will be listed here with the measured
        value, the required value and the rule it breaks.
      </p>
    );
  }
  return <ModelSummary result={result} />;
}
