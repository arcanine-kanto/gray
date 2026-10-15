"use client";

import { useMemo } from "react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { indexElements } from "@/lib/element-index";
import type { LoadedIfc } from "@/lib/ifc/load-ifc";
import { buildingSubject, indexReport, type ComplianceReport, type RuleDefinition } from "@/lib/rules";
import { orderForTable, pinNumbers, violationPins } from "@/lib/violation-pins";
import { BuildingFigures } from "./building-figures";
import { ElementDetails } from "./element-details";
import { ExportButtons } from "./export-buttons";
import { ExtractionSummary } from "./extraction-summary";
import { ModelSummary } from "./model-summary";
import { PlaceholderBanner } from "./placeholder-banner";
import { ResultsSummary } from "./results-summary";
import { SkippedList } from "./skipped-list";
import { ViolationsTable } from "./violations-table";

interface ResultsPanelProps {
  result: LoadedIfc | null;
  report: ComplianceReport | null;
  rules: readonly RuleDefinition[];
  selectedId: string | null;
  /** `focus: true` also flies the 3D camera to the element (used by clicks in the table, not by clicks in the 3D view). */
  onSelect: (elementId: string | null, options?: { focus?: boolean }) => void;
}

/** Right-hand panel: export buttons, violations (with details), the data the file provides, and facts about the 3D model. */
export function ResultsPanel({ result, report, rules, selectedId, onSelect }: ResultsPanelProps) {
  const elementInfo = useMemo(() => (result ? indexElements(result.building) : new Map()), [result]);
  const index = useMemo(() => (report ? indexReport(report) : null), [report]);
  const wholeBuildingId = result ? buildingSubject(result.building).id : "";
  const ordered = useMemo(() => orderForTable(report?.violations ?? [], wholeBuildingId), [report, wholeBuildingId]);
  const numbers = useMemo(() => pinNumbers(violationPins(ordered.pinnable)), [ordered]);
  const meshTypes = useMemo(() => new Map([...(result?.meshes ?? []), ...(result?.spaceMeshes ?? [])].map((m) => [m.elementId, m.ifcType])), [result]);

  if (!result || !report || !index) {
    return (
      <p className="text-sm text-muted-foreground">
        No results yet. Load a model or try the demo apartment: each violation is then listed here with the measured value, the required value and the rule it breaks.
      </p>
    );
  }

  return (
    <div className="space-y-3">
      <ExportButtons result={result} report={report} rules={rules} />
      <Tabs defaultValue="violations">
        <TabsList className="w-full">
          <TabsTrigger value="violations">Violations ({report.summary.violations})</TabsTrigger>
          <TabsTrigger value="data">Building data</TabsTrigger>
          <TabsTrigger value="model">3D model</TabsTrigger>
        </TabsList>

        <TabsContent value="violations" className="space-y-4 pt-3">
          <PlaceholderBanner rules={rules} />
          <ResultsSummary report={report} wholeBuildingId={wholeBuildingId} />
          {selectedId && (
            <ElementDetails
              elementId={selectedId}
              info={elementInfo.get(selectedId) ?? null}
              meshType={meshTypes.get(selectedId) ?? null}
              findings={index.evaluated.get(selectedId)}
              skipped={index.skipped.get(selectedId) ?? []}
              notApplicable={index.notApplicable.get(selectedId) ?? []}
              notes={index.notes.get(selectedId) ?? []}
              onClear={() => onSelect(null)}
            />
          )}
          {report.summary.rulesRun === 0 ? (
            <p className="rounded-md border p-3 text-sm" role="status">
              All rules are switched off, so nothing was checked. Switch a rule on under &ldquo;3. Rules&rdquo;.
            </p>
          ) : report.summary.elementsChecked === 0 ? (
            <p className="rounded-md border p-3 text-sm" role="status">
              Nothing could be checked. This model contains none of the elements the enabled rules look at (doors, rooms, stair flights), or the data they need is
              missing. See the lists below and the &ldquo;Building data&rdquo; tab. This is not the same as &ldquo;no violations&rdquo;.
            </p>
          ) : (
            <ViolationsTable violations={ordered.all} wholeBuildingId={wholeBuildingId} numbers={numbers} info={elementInfo} selectedId={selectedId} onSelect={(id) => onSelect(id, { focus: true })} />
          )}
          <SkippedList index={index} info={elementInfo} onSelect={(id) => onSelect(id, { focus: true })} />
        </TabsContent>
        <TabsContent value="data" className="space-y-5 pt-3">
          <BuildingFigures building={result.building} project={report.project} />
          <ExtractionSummary building={result.building} report={result.report} />
        </TabsContent>
        <TabsContent value="model" className="pt-3">
          <ModelSummary result={result} />
        </TabsContent>
      </Tabs>
    </div>
  );
}
