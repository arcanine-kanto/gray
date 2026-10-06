import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { LoadedIfc } from "@/lib/ifc/load-ifc";
import { ExtractionSummary } from "./extraction-summary";
import { ModelSummary } from "./model-summary";

/**
 * Right-hand panel. Now: what the file contains (building data) and facts about the 3D model.
 * Phase 5 adds the violations table and details here.
 */
export function ResultsPanel({ result }: { result: LoadedIfc | null }) {
  if (!result) {
    return (
      <p className="text-sm text-muted-foreground">
        No results yet. Once a model is loaded and checked, each violation will be listed here with the measured
        value, the required value and the rule it breaks.
      </p>
    );
  }
  return (
    <Tabs defaultValue="data">
      <TabsList className="w-full">
        <TabsTrigger value="data">Building data</TabsTrigger>
        <TabsTrigger value="model">3D model</TabsTrigger>
      </TabsList>
      <TabsContent value="data" className="pt-3">
        <ExtractionSummary building={result.building} report={result.report} />
      </TabsContent>
      <TabsContent value="model" className="pt-3">
        <ModelSummary result={result} />
      </TabsContent>
    </Tabs>
  );
}
