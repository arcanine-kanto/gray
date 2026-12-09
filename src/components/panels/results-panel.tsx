"use client";

import { useMemo, useState } from "react";
import { createPortal, flushSync } from "react-dom";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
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
import { ReviewQueue } from "./review-queue";
import { ReviewSheet } from "./review-sheet";
import { RoomsPanel } from "./rooms-panel";
import { reviewItems } from "@/lib/review-queue";
import type { RoomUse } from "@/lib/domain/room-use";
import type { ReviewNotes } from "@/lib/review-session";

interface ResultsPanelProps {
  result: LoadedIfc | null;
  report: ComplianceReport | null;
  rules: readonly RuleDefinition[];
  selectedId: string | null;
  review: ReviewNotes;
  onReviewChange: (review: ReviewNotes) => void;
  onAssignRooms: (ids: string[], use: RoomUse | null) => void;
  tab: string;
  onTabChange: (tab: string) => void;
  /** `focus: true` also flies the 3D camera to the element (used by clicks in the table, not by clicks in the 3D view). */
  onSelect: (elementId: string | null, options?: { focus?: boolean }) => void;
}

/** Right-hand panel: export buttons, violations (with details), the data the file provides, and facts about the 3D model. */
export function ResultsPanel({ result, report, rules, selectedId, onSelect, review, onReviewChange, onAssignRooms, tab, onTabChange }: ResultsPanelProps) {
  const [showPrintSheet, setShowPrintSheet] = useState(false);
  const elementInfo = useMemo(() => (result ? indexElements(result.building) : new Map()), [result]);
  const index = useMemo(() => (report ? indexReport(report) : null), [report]);
  const wholeBuildingId = result ? buildingSubject(result.building).id : "";
  const ordered = useMemo(() => orderForTable(report?.violations ?? [], wholeBuildingId), [report, wholeBuildingId]);
  const numbers = useMemo(() => pinNumbers(violationPins(ordered.pinnable)), [ordered]);
  const meshTypes = useMemo(() => new Map([...(result?.meshes ?? []), ...(result?.spaceMeshes ?? [])].map((m) => [m.elementId, m.ifcType])), [result]);

  const items = useMemo(() => report ? reviewItems(report, rules, elementInfo) : [], [report, rules, elementInfo]);
  const locate = (id: string) => onSelect(id, { focus: true });

  if (!result || !report || !index) {
    return (
      <p className="text-sm text-muted-foreground">
        Load an IFC model or try the demo apartment to start a review.
      </p>
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" onClick={() => {
          flushSync(() => setShowPrintSheet(true));
          window.print();
        }}>Print review</Button>
        <ExportButtons result={result} report={report} rules={rules} />
      </div>
      {showPrintSheet && createPortal(
        <ReviewSheet projectName={result.building.projectName} review={review} report={report} rules={rules} items={items} info={elementInfo} />,
        document.body,
      )}
      <Tabs value={tab} onValueChange={onTabChange}>
        <TabsList className="w-full">
          <TabsTrigger value="review">Review</TabsTrigger>
          <TabsTrigger value="rooms">Rooms</TabsTrigger>
          <TabsTrigger value="data">Coverage</TabsTrigger>
          <TabsTrigger value="model">Model</TabsTrigger>
        </TabsList>

        <TabsContent value="review" className="space-y-4 pt-3">
          {rules.some((rule) => rule.enabled && rule.verified) && (
            <p className="text-xs text-muted-foreground">UDCPR screening uses the 30 January 2025 compilation. Confirm local applicability and later amendments before relying on findings.</p>
          )}
          <PlaceholderBanner rules={rules} />
          <ResultsSummary report={report} wholeBuildingId={wholeBuildingId} actions={items.length} />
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
          {report.summary.rulesRun === 0 && (
            <p className="rounded-md border p-3 text-sm" role="status">Choose a rule under Rules to start checking this model.</p>
          )}
          <details className="space-y-2 rounded-md border p-3" open={review.notes.trim() ? true : undefined}>
            <summary className="cursor-pointer text-sm font-medium">Reviewer details and notes</summary>
            <label className="block text-xs">Review title
              <Input value={review.title} placeholder={result.building.projectName || "Review title"}
                onChange={(event) => onReviewChange({ ...review, title: event.target.value })} />
            </label>
            <label className="block text-xs">Reviewer
              <Input value={review.reviewer} onChange={(event) => onReviewChange({ ...review, reviewer: event.target.value })} />
            </label>
            <label className="block text-xs">Notes for the handoff
              <textarea className="border-input bg-background w-full rounded-md border p-2 text-sm" rows={4} value={review.notes}
                onChange={(event) => onReviewChange({ ...review, notes: event.target.value })} />
            </label>
          </details>
          <ReviewQueue items={items} numbers={numbers} canLocate={(id) => meshTypes.has(id)} onLocate={locate} onOpenRooms={() => onTabChange("rooms")} />
        </TabsContent>
        <TabsContent value="rooms" className="pt-3">
          <RoomsPanel spaces={result.building.spaces} roomUses={report.project.roomUses ?? {}} info={elementInfo}
            canLocate={(id) => meshTypes.has(id)} onLocate={locate} onAssign={onAssignRooms} />
        </TabsContent>
        <TabsContent value="data" className="space-y-5 pt-3">
          <section aria-label="Rule coverage" className="space-y-2">
            <h3 className="text-sm font-semibold">Rule coverage</h3>
            {report.results.length === 0 && <p className="text-sm text-muted-foreground">No rules ran.</p>}
            <ul className="space-y-1.5">
              {report.results.map((result) => (
                <li key={result.ruleId} className="rounded-md border p-2">
                  <p className="text-sm font-medium">{result.ruleName}</p>
                  <p className="text-xs text-muted-foreground">{result.error ? "Could not run"
                    : `${result.checkedElementIds.length} checked · ${result.fallbackElementIds.length} estimated · ${result.skipped.length} pending · ${result.notApplicableElementIds.length} out of scope`}</p>
                </li>
              ))}
            </ul>
          </section>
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
