"use client";

import { Building2 } from "lucide-react";
import dynamic from "next/dynamic";
import { useMemo, useRef, useState, type ReactNode } from "react";
import { ResultsPanel } from "@/components/panels/results-panel";
import { RulesPanel } from "@/components/panels/rules-panel";
import { SamplesPanel } from "@/components/panels/samples-panel";
import { UploadPanel, type SelectedFile } from "@/components/panels/upload-panel";
import { ViewerEmptyState } from "@/components/panels/viewer-empty-state";
import { ErrorState, LoadingState } from "@/components/panels/viewer-status";
import { ThemeToggle } from "@/components/theme-toggle";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Separator } from "@/components/ui/separator";
import { createDemoModel } from "@/lib/demo-model";
import type { LoadedIfc, LoadStage } from "@/lib/ifc/load-ifc"; // type-only: web-ifc itself is imported lazily below
import { defaultRuleDefinitions, indexReport, runRules, type ComplianceReport } from "@/lib/rules";
import type { ViewerStatus } from "@/components/viewer/viewer-scene";

// The viewer is client-only: three.js and WebGL need `window`, which does not exist during server rendering.
const ModelViewer = dynamic(() => import("@/components/viewer/model-viewer"), {
  ssr: false,
  loading: () => <LoadingState label="Starting 3D view…" percent={100} />,
});

type LoadState =
  | { status: "idle" }
  | { status: "loading"; stage: LoadStage | "reading" }
  | { status: "ready"; result: LoadedIfc; report: ComplianceReport }
  | { status: "error"; message: string };

const STAGE_LABEL: Record<LoadStage | "reading", { label: string; percent: number }> = {
  reading: { label: "Reading file…", percent: 10 },
  initialising: { label: "Starting the IFC engine…", percent: 25 },
  parsing: { label: "Parsing the IFC model…", percent: 50 },
  geometry: { label: "Building 3D geometry…", percent: 70 },
  extracting: { label: "Reading building data…", percent: 90 },
};

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-3">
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
  // The rules that run. Phase 6 lets the user edit them; for now these are the defaults from rules.config.json.
  const [rules] = useState(defaultRuleDefinitions);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [focusNonce, setFocusNonce] = useState(0);
  // Each load gets a number; results of a load that was superseded (new file picked, or cleared) are ignored.
  const runId = useRef(0);

  /** Run the rules on a freshly loaded model. Called from event handlers, so reading the clock here is fine. */
  function check(result: LoadedIfc): LoadState {
    return { status: "ready", result, report: runRules(result.building, rules, new Date().toISOString()) };
  }

  async function startLoad(file: SelectedFile) {
    const id = ++runId.current;
    const isCurrent = () => id === runId.current;
    setSelected(file);
    setSelectedId(null);
    setLoad({ status: "loading", stage: "reading" });
    try {
      const buffer = await file.file.arrayBuffer();
      if (!isCurrent()) return;
      // Imported on demand so web-ifc (and its WASM) is only ever loaded in the browser, and only when needed.
      const { loadIfc } = await import("@/lib/ifc/load-ifc");
      const result = await loadIfc(new Uint8Array(buffer), file.name, {
        wasmPath: "/wasm/",
        onProgress: (stage) => isCurrent() && setLoad({ status: "loading", stage }),
      });
      if (isCurrent()) setLoad(check(result));
    } catch (error) {
      if (!isCurrent()) return;
      console.error(error);
      const friendly = error instanceof Error && error.name === "IfcLoadError";
      setLoad({
        status: "error",
        message: friendly ? error.message : "Something unexpected went wrong while loading this file.",
      });
    }
  }

  function startDemo() {
    runId.current++; // abandon any load in flight
    setSelected(null);
    setSelectedId(null);
    setLoad(check(createDemoModel()));
  }

  function clear() {
    runId.current++; // abandon any load in flight
    setSelected(null);
    setSelectedId(null);
    setLoad({ status: "idle" });
  }

  /** Select an element from the 3D view (no camera move) or from the results (`focus`: fly the camera to it). */
  function select(elementId: string | null, options?: { focus?: boolean }) {
    setSelectedId(elementId);
    if (elementId && options?.focus) setFocusNonce((n) => n + 1);
  }

  // Which elements to paint red / green. Elements missing from the map are painted as grey context.
  // null while no rule has run, so the viewer then shows the file's own colours.
  const statuses = useMemo(() => {
    if (load.status !== "ready" || load.report.summary.rulesRun === 0) return null;
    const map = new Map<string, ViewerStatus>();
    for (const [id, entry] of indexReport(load.report).evaluated) map.set(id, entry.status);
    return map;
  }, [load]);

  const loading = load.status === "loading";

  return (
    <div className="flex min-h-dvh flex-col lg:h-dvh">
      <header className="flex h-14 shrink-0 items-center justify-between border-b px-4">
        <div className="flex items-center gap-2">
          <Building2 className="size-5" aria-hidden="true" />
          <h1 className="text-base font-semibold">BIM Code Compliance Checker</h1>
          <span className="hidden text-sm text-muted-foreground sm:inline">Maharashtra (UDCPR 2020)</span>
        </div>
        <ThemeToggle />
      </header>

      <main className="grid flex-1 grid-cols-1 lg:min-h-0 lg:grid-cols-[320px_minmax(0,1fr)_360px]">
        <aside aria-label="Model and rules" className="border-b lg:min-h-0 lg:border-r lg:border-b-0">
          <ScrollArea className="h-full [&>[data-slot=scroll-area-viewport]>div]:block!">
            <div className="space-y-6 p-4">
              <Section title="1. Model">
                <UploadPanel selected={selected} onSelect={(file) => void startLoad(file)} onClear={clear} />
                <Separator />
                <SamplesPanel
                  disabled={loading}
                  onPick={(file) => void startLoad(file)}
                  onError={(message) => setLoad({ status: "error", message })}
                  onDemo={startDemo}
                />
              </Section>
              <Separator />
              <Section title="2. Rules">
                <RulesPanel />
              </Section>
            </div>
          </ScrollArea>
        </aside>

        <section aria-label="3D viewer" className="min-h-72 border-b lg:min-h-0 lg:border-b-0">
          {load.status === "ready" ? (
            <ModelViewer
              meshes={load.result.meshes}
              spaceMeshes={load.result.spaceMeshes}
              statuses={statuses}
              selectedId={selectedId}
              onSelect={select}
              focusNonce={focusNonce}
            />
          ) : load.status === "loading" ? (
            <LoadingState {...STAGE_LABEL[load.stage]} fileName={selected?.name} />
          ) : load.status === "error" ? (
            <ErrorState message={load.message} />
          ) : (
            <ViewerEmptyState />
          )}
        </section>

        <aside aria-label="Results" className="lg:min-h-0 lg:border-l">
          <ScrollArea className="h-full [&>[data-slot=scroll-area-viewport]>div]:block!">
            <div className="space-y-3 p-4">
              <Section title="3. Results">
                <ResultsPanel
                  result={load.status === "ready" ? load.result : null}
                  report={load.status === "ready" ? load.report : null}
                  rules={rules}
                  selectedId={selectedId}
                  onSelect={select}
                />
              </Section>
            </div>
          </ScrollArea>
        </aside>
      </main>
    </div>
  );
}
