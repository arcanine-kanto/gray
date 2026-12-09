"use client";

import { Building2 } from "lucide-react";
import dynamic from "next/dynamic";
import { Button } from "@/components/ui/button";
import { useMemo, useRef, useState, type ReactNode } from "react";
import { ProjectPanel } from "@/components/panels/project-panel";
import { ResultsPanel } from "@/components/panels/results-panel";
import { RulesPanel, type RuleStatus } from "@/components/panels/rules-panel";
import { SamplesPanel } from "@/components/panels/samples-panel";
import { UploadPanel, type SelectedFile } from "@/components/panels/upload-panel";
import { ViewerEmptyState } from "@/components/panels/viewer-empty-state";
import { ErrorState, LoadingState } from "@/components/panels/viewer-status";
import { ThemeToggle } from "@/components/theme-toggle";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Separator } from "@/components/ui/separator";
import { EMPTY_PROJECT, type ProjectInfo } from "@/lib/domain/project";
import { isAbortError } from "@/lib/ifc/load-in-worker";
import type { LoadedIfc, LoadStage } from "@/lib/ifc/load-ifc"; // type-only: web-ifc itself is imported lazily below
import { buildingSubject, defaultRuleDefinitions, indexReport, runRules, withRuleEnabled, withRuleParam, type ComplianceReport, type ParamValue, type RuleDefinition } from "@/lib/rules";
import type { ViewerStatus } from "@/components/viewer/viewer-scene";
import { indexElements } from "@/lib/element-index";
import { orderForTable, violationPins } from "@/lib/violation-pins";
import { prefillFromSite } from "@/lib/project-fields";
import type { RoomUse } from "@/lib/domain/room-use";
import { downloadText } from "@/lib/download";
import { EMPTY_REVIEW_NOTES, parseReview, reviewModelHash, serializeReview, type ReviewSession } from "@/lib/review-session";
import type { SampleModel } from "@/lib/samples";

// The viewer is client-only: three.js and WebGL need `window`, which does not exist during server rendering.
const ModelViewer = dynamic(() => import("@/components/viewer/model-viewer"), {
  ssr: false,
  loading: () => <LoadingState label="Starting 3D view…" percent={100} />,
});

type LoadState =
  | { status: "idle" }
  | { status: "loading"; stage: LoadStage | "reading"; fraction?: number }
  | { status: "ready"; result: LoadedIfc; report: ComplianceReport }
  | { status: "error"; message: string };

/** Label and bar position for each loading step. Parsing is one blocking call with no sub-progress; geometry reports how far it is. */
function stageProgress(stage: LoadStage | "reading", fraction?: number): { label: string; percent: number } {
  switch (stage) {
    case "reading":
      return { label: "Reading file…", percent: 5 };
    case "initialising":
      return { label: "Starting the IFC engine…", percent: 12 };
    case "parsing":
      return { label: "Parsing the IFC model…", percent: 20 };
    case "geometry":
      return { label: "Building 3D geometry…", percent: 30 + 50 * (fraction ?? 0) };
    case "extracting":
      return { label: "Reading building data…", percent: 90 };
  }
}

function Section({ id, title, children }: { id?: string; title: string; children: ReactNode }) {
  return (
    <section id={id} className="scroll-mt-4 space-y-3">
      <h2 className="text-sm font-semibold">{title}</h2>
      {children}
    </section>
  );
}

/**
 * Top-level layout: left (inputs + rules) | centre (3D viewer) | right (results).
 * Stacks vertically on narrow screens. Holds the only page-level state: the chosen file.
 */
export function AppShell() {
  const [selected, setSelected] = useState<SelectedFile | null>(null);
  const [load, setLoad] = useState<LoadState>({ status: "idle" });
  // The rules that run, as the user has edited them (on/off, thresholds). They start as the defaults from rules.config.json.
  const [rules, setRules] = useState(defaultRuleDefinitions);
  // Async loading finishes later than the click that started it, so it reads the CURRENT rules from here, not from a stale closure.
  const rulesRef = useRef(rules);
  const [resetNonce, setResetNonce] = useState(0);
  // Plot facts typed under "Project details" (not remembered between visits: they belong to one project). Ref for the same reason as rulesRef.
  const [project, setProject] = useState<ProjectInfo>(EMPTY_PROJECT);
  const projectRef = useRef(project);
  const [prefilled, setPrefilled] = useState<string[]>([]);
  const [projectNonce, setProjectNonce] = useState(0);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [focusNonce, setFocusNonce] = useState(0);
  const [viewerExpanded, setViewerExpanded] = useState(false);
  const [resultsTab, setResultsTab] = useState("review");
  const [review, setReview] = useState(EMPTY_REVIEW_NOTES);
  const [pendingReview, setPendingReview] = useState<ReviewSession | null>(null);
  const [reviewNotice, setReviewNotice] = useState<{ text: string; error?: boolean } | null>(null);
  const [reviewBusy, setReviewBusy] = useState(false);
  const reviewInput = useRef<HTMLInputElement>(null);
  const reviewedFile = useRef<File | null>(null);
  // Each load gets a number; results of a load that was superseded (new file picked, or cleared) are ignored.
  const runId = useRef(0);
  // The load in flight, so a new load, Clear, or Cancel can stop it for real (this terminates the worker and frees its memory).
  const abortRef = useRef<AbortController | null>(null);

  /**
   * Run the rules on a freshly loaded model. Called from event handlers, so reading the clock here is fine.
   * Empty Project details fields are first filled from the plot values the file declares (Pset_SiteCommon), if any.
   */
  function check(result: LoadedIfc): LoadState {
    const { project: next, filled } = prefillFromSite(projectRef.current, result.building.site);
    if (filled.length > 0) {
      projectRef.current = next;
      setProject(next);
      setProjectNonce((n) => n + 1); // the fields show the prefilled values
    }
    setPrefilled(filled);
    return { status: "ready", result, report: runRules(result.building, rulesRef.current, new Date().toISOString(), projectRef.current) };
  }

  /** The user changed a rule: remember it and re-run the rules on the model that is already loaded (cheap: milliseconds). */
  function changeRules(next: RuleDefinition[]) {
    rulesRef.current = next;
    setRules(next);
    const generatedAt = new Date().toISOString();
    setLoad((current) => (current.status === "ready" ? { ...current, report: runRules(current.result.building, next, generatedAt, projectRef.current) } : current));
  }

  /** The user changed a Project details field: re-run the rules, as for a rule change. */
  function changeProject<Key extends keyof ProjectInfo>(key: Key, value: ProjectInfo[Key]) {
    const next = { ...projectRef.current, [key]: value };
    if (key === "plinthDatum" && projectRef.current.plinthDatum !== value) next.plinthClearanceMm = null;
    projectRef.current = next;
    setProject(next);
    const generatedAt = new Date().toISOString();
    setLoad((current) => (current.status === "ready" ? { ...current, report: runRules(current.result.building, rulesRef.current, generatedAt, next) } : current));
  }

  function resetRules() {
    setResetNonce((n) => n + 1); // makes every settings field re-read its value
    changeRules(defaultRuleDefinitions());
  }

  function setReviewInputs(nextProject: ProjectInfo, nextRules: RuleDefinition[], nextReview: typeof review) {
    projectRef.current = nextProject;
    rulesRef.current = nextRules;
    setProject(nextProject);
    setRules(nextRules);
    setReview(nextReview);
    setPrefilled([]);
    setProjectNonce((value) => value + 1);
    setResetNonce((value) => value + 1);
  }

  function restoreReview(saved: ReviewSession, result: LoadedIfc) {
    const spaceIds = new Set(result.building.spaces.map((space) => space.id));
    if (Object.keys(saved.project.roomUses ?? {}).some((id) => !spaceIds.has(id))) {
      throw new Error("The saved review contains room assignments that are absent from this IFC.");
    }
    setReviewInputs(saved.project, saved.rules, saved.review);
    setPendingReview(null);
    setSelectedId(null);
    setReviewNotice({ text: "Review restored." });
    setLoad({ status: "ready", result, report: runRules(result.building, saved.rules, new Date().toISOString(), saved.project) });
  }

  async function saveReview() {
    if (!selected || load.status !== "ready") return;
    setReviewBusy(true);
    setReviewNotice(null);
    try {
      const sha256 = await reviewModelHash(await selected.file.arrayBuffer());
      const model = { name: selected.name, sha256 };
      downloadText(selected.name.replace(/\.ifc$/i, "") + ".articuno-review.json", "application/json",
        serializeReview({ model, project, review, rules }));
      setReviewNotice({ text: "Review downloaded. Keep the IFC with this file to reopen it later." });
    } catch (error) {
      setReviewNotice({ text: error instanceof Error ? error.message : "The review could not be saved.", error: true });
    } finally {
      setReviewBusy(false);
    }
  }

  async function openReview(file: File) {
    setReviewBusy(true);
    setReviewNotice(null);
    const currentRun = runId.current;
    try {
      const saved = parseReview(await file.text());
      if (selected && load.status === "ready") {
        const sha256 = await reviewModelHash(await selected.file.arrayBuffer());
        if (runId.current === currentRun && sha256 === saved.model.sha256) {
          restoreReview(saved, load.result);
          return;
        }
      }
      setPendingReview(saved);
    } catch (error) {
      setReviewNotice({ text: error instanceof SyntaxError ? "The review file is not valid JSON."
        : error instanceof Error ? error.message : "The review could not be opened.", error: true });
    } finally {
      setReviewBusy(false);
    }
  }

  function assignRooms(ids: string[], use: RoomUse | null) {
    const roomUses = { ...projectRef.current.roomUses };
    for (const id of ids) {
      if (use === null) delete roomUses[id];
      else roomUses[id] = use;
    }
    changeProject("roomUses", roomUses);
  }

  async function startLoad(file: SelectedFile, scenario?: SampleModel["scenario"]) {
    if (reviewBusy) return;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    const id = ++runId.current;
    const isCurrent = () => id === runId.current;
    setReviewNotice(null);
    setSelected(file);
    setSelectedId(null);
    setViewerExpanded(false);
    setResultsTab("review");
    setLoad({ status: "loading", stage: "reading" });
    try {
      const buffer = await file.file.arrayBuffer();
      if (!isCurrent()) return;
      if (pendingReview) {
        const sha256 = await reviewModelHash(buffer);
        if (!isCurrent()) return;
        if (sha256 !== pendingReview.model.sha256) {
          throw new Error(`This IFC does not match the saved review. Choose ${pendingReview.model.name}.`);
        }
      }
      // Imported on demand: the IFC reader (web-ifc and its WASM) runs in a Web Worker, so the page stays responsive
      // while a large file loads, and only ever loads when a file is chosen.
      const { loadIfcInWorker } = await import("@/lib/ifc/load-in-worker");
      const result = await loadIfcInWorker(buffer, file.name, {
        wasmPath: "/wasm/",
        signal: controller.signal,
        onProgress: (stage, fraction) => isCurrent() && setLoad({ status: "loading", stage, fraction }),
      });
      if (!isCurrent()) return;
      if (pendingReview) {
        restoreReview(pendingReview, result);
      } else {
        if (scenario) {
          const demoRules = defaultRuleDefinitions().map((rule) => ({ ...rule, enabled: scenario.enableAllRules || rule.enabled }));
          setReviewInputs({ ...EMPTY_PROJECT, ...scenario.project }, demoRules, EMPTY_REVIEW_NOTES);
        } else if (reviewedFile.current && reviewedFile.current !== file.file) {
          setReviewInputs(EMPTY_PROJECT, defaultRuleDefinitions(), EMPTY_REVIEW_NOTES);
        }
        setLoad(check(result));
      }
      reviewedFile.current = file.file;
      showViewerOnSmallScreen();
    } catch (error) {
      if (!isCurrent() || isAbortError(error)) return; // cancelled or superseded: the new state was already set
      if (pendingReview && load.status === "ready") {
        setSelected(selected);
        setLoad(load);
        setReviewNotice({ text: error instanceof Error ? error.message : "The matching IFC could not be read.", error: true });
        return;
      }
      const friendly = error instanceof Error && error.name === "IfcLoadError";
      setLoad({
        status: "error",
        message: (friendly || pendingReview) && error instanceof Error ? error.message : "Something unexpected went wrong while loading this file.",
      });
    }
  }

  function clear() {
    abortRef.current?.abort();
    runId.current++; // abandon any load in flight
    if (reviewedFile.current) {
      setReviewInputs(EMPTY_PROJECT, defaultRuleDefinitions(), EMPTY_REVIEW_NOTES);
      reviewedFile.current = null;
    }
    setSelected(null);
    setSelectedId(null);
    setViewerExpanded(false);
    setLoad({ status: "idle" });
  }

  /** Select an element from the 3D view (no camera move) or from the results (`focus`: fly the camera to it). */
  function select(elementId: string | null, options?: { focus?: boolean }) {
    setSelectedId(elementId);
    if (elementId && options?.focus) setFocusNonce((n) => n + 1);
  }

  function showSelectionReview() {
    setViewerExpanded(false);
    setResultsTab("review");
    requestAnimationFrame(() => {
      const target = document.getElementById(selectedId ? "selected-element-details" : "review-results");
      target?.scrollIntoView({ block: "nearest" });
    });
  }

  function showViewerOnSmallScreen() {
    if (window.matchMedia("(max-width: 63.9375rem)").matches) {
      requestAnimationFrame(() => document.getElementById("viewer-workspace")?.scrollIntoView({ block: "start" }));
    }
  }

  /** What each rule found, shown beside its switch. */
  const ruleStatuses = useMemo(() => {
    if (load.status !== "ready") return null;
    return new Map<string, RuleStatus>(
      load.report.results.map((r) => [r.ruleId, {
        violations: r.violations.length,
        checked: r.checkedElementIds.length,
        skipped: r.skipped.length,
        error: r.error,
        needsProjectDetails: r.skipped.some((s) => s.needsProjectDetails),
      }]),
    );
  }, [load]);

  const elementInfo = useMemo(() => load.status === "ready" ? indexElements(load.result.building) : new Map(), [load]);
  const reportIndex = useMemo(() => load.status === "ready" ? indexReport(load.report) : null, [load]);

  // Which elements to paint red / green. Elements missing from the map are painted as grey context.
  // null while no rule has run, so the viewer then shows the file's own colours.
  const statuses = useMemo(() => {
    if (!reportIndex || load.status !== "ready" || load.report.summary.rulesRun === 0) return null;
    const map = new Map<string, ViewerStatus>();
    for (const [id, entry] of reportIndex.evaluated) map.set(id, entry.status);
    return map;
  }, [load, reportIndex]);

  // Numbered markers for the violating elements: the same numbers appear on the pins in 3D and in the results table.
  const pins = useMemo(() => {
    if (load.status !== "ready") return [];
    const { pinnable } = orderForTable(load.report.violations, buildingSubject(load.result.building).id);
    return violationPins(pinnable, (id) => {
      const item = elementInfo.get(id);
      return item ? [item.label, item.where].filter(Boolean).join(", ") : undefined;
    });
  }, [load, elementInfo]);

  const loading = load.status === "loading";

  return (
    <div className="flex min-h-dvh flex-col lg:h-dvh app-screen">
      <header className="flex h-14 shrink-0 items-center justify-between border-b px-4">
        <div className="flex items-center gap-2">
          <Building2 className="size-5" aria-hidden="true" />
          <h1 className="text-base font-semibold">BIM Code Compliance Checker</h1>
          <span className="hidden text-sm text-muted-foreground sm:inline">Maharashtra (UDCPR 2020)</span>
        </div>
        <ThemeToggle />
      </header>

      <main className={`grid flex-1 grid-cols-1 lg:min-h-0 ${viewerExpanded ? "" : "lg:grid-cols-[320px_minmax(0,1fr)_360px]"}`}>
        <aside aria-label="Model and rules" className={viewerExpanded ? "hidden" : "border-b lg:min-h-0 lg:border-r lg:border-b-0"}>
          <ScrollArea className="h-full [&>[data-slot=scroll-area-viewport]>div]:block!">
            <div className="space-y-6 p-4">
              <Section id="model-input" title="1. Model">
                <UploadPanel selected={selected} onSelect={(file) => void startLoad(file)} onClear={clear} disabled={reviewBusy} />
                <div className="flex flex-wrap gap-2">
                  <Button size="sm" variant="outline" disabled={reviewBusy || loading} onClick={() => reviewInput.current?.click()}>Open saved review</Button>
                  <Button size="sm" variant="outline" disabled={reviewBusy || load.status !== "ready"} onClick={() => void saveReview()}>Save review</Button>
                  <input ref={reviewInput} type="file" hidden accept=".json,application/json" aria-label="Saved review file" onChange={(event) => {
                    const file = event.target.files?.[0];
                    event.target.value = "";
                    if (file) void openReview(file);
                  }} />
                </div>
                {pendingReview && (
                  <div className="rounded-md border p-2 text-xs">
                    <p role="status">Choose <strong className="break-all">{pendingReview.model.name}</strong> to restore the review.</p>
                    <Button size="xs" variant="ghost" disabled={loading} onClick={() => setPendingReview(null)}>Dismiss</Button>
                  </div>
                )}
                {reviewNotice && <p className={reviewNotice.error ? "text-xs text-destructive" : "text-xs text-muted-foreground"}
                  role={reviewNotice.error ? "alert" : "status"}>{reviewNotice.text}</p>}
                <Separator />
                <SamplesPanel
                  disabled={loading || reviewBusy}
                  onPick={(file, scenario) => void startLoad(file, scenario)}
                  onError={(message) => setLoad({ status: "error", message })}
                />
              </Section>
              <Separator />
              <Section id="project-details" title="2. Project details">
                <ProjectPanel project={project} prefilled={prefilled} resetNonce={projectNonce} onChange={changeProject} />
              </Section>
              <Separator />
              <Section title="3. Rules">
                <RulesPanel
                  rules={rules}
                  statuses={ruleStatuses}
                  resetNonce={resetNonce}
                  onToggle={(id, enabled) => changeRules(withRuleEnabled(rules, id, enabled))}
                  onParamChange={(id, key, value: ParamValue) => changeRules(withRuleParam(rules, id, key, value))}
                  onReset={resetRules}
                />
              </Section>
            </div>
          </ScrollArea>
        </aside>

        <section id="viewer-workspace" aria-label="3D viewer" className="min-h-72 min-w-0 border-b lg:min-h-0 lg:border-b-0">
          {load.status === "ready" ? (
            <ModelViewer
              result={load.result}
              elements={elementInfo}
              statuses={statuses}
              pins={pins}
              selectedId={selectedId}
              selectedFindings={selectedId ? reportIndex?.evaluated.get(selectedId) : undefined}
              selectedPendingCount={selectedId ? (reportIndex?.skipped.get(selectedId)?.length ?? 0) : 0}
              onSelect={select}
              onReview={showSelectionReview}
              focusNonce={focusNonce}
              expanded={viewerExpanded}
              onToggleExpanded={() => {
                setViewerExpanded((expanded) => !expanded);
                showViewerOnSmallScreen();
              }}
            />
          ) : load.status === "loading" ? (
            <LoadingState {...stageProgress(load.stage, load.fraction)} fileName={selected?.name} onCancel={clear} />
          ) : load.status === "error" ? (
            <ErrorState message={load.message} />
          ) : (
            <ViewerEmptyState />
          )}
        </section>

        <aside aria-label="Results" className={viewerExpanded ? "hidden" : "lg:min-h-0 lg:border-l"}>
          <ScrollArea className="h-full [&>[data-slot=scroll-area-viewport]>div]:block!">
            <div className="space-y-3 p-4">
              <Section id="review-results" title="4. Results">
                <ResultsPanel
                  result={load.status === "ready" ? load.result : null}
                  report={load.status === "ready" ? load.report : null}
                  rules={rules}
                  selectedId={selectedId}
                  onSelect={select}
                  key={load.status === "ready" ? load.result.building.fileName : "no-model"}
                  review={review}
                  onReviewChange={setReview}
                  onAssignRooms={assignRooms}
                  tab={resultsTab}
                  onTabChange={setResultsTab}
                />
              </Section>
            </div>
          </ScrollArea>
        </aside>
      </main>
    </div>
  );
}
