"use client";

import { Box, Focus, Grid2X2, Maximize2, Minimize2, Minus, PanelTop, Plus, Search } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { ElementInfo } from "@/lib/element-index";
import type { LoadedIfc } from "@/lib/ifc/load-ifc";
import type { ElementFindings } from "@/lib/rules";
import type { ViolationPin } from "@/lib/violation-pins";
import { ModelExplorer } from "./model-explorer";
import { ModelInspector } from "./model-inspector";
import { ViewerLegend } from "./viewer-legend";
import { isWebGLAvailable, ViewerScene, type CameraView, type ViewerStatus, type ViewMode } from "./viewer-scene";

interface ModelViewerProps {
  result: LoadedIfc;
  elements: ReadonlyMap<string, ElementInfo>;
  statuses: ReadonlyMap<string, ViewerStatus> | null;
  pins: readonly ViolationPin[];
  selectedId: string | null;
  selectedFindings: ElementFindings | undefined;
  selectedPendingCount: number;
  onSelect: (elementId: string | null, options?: { focus?: boolean }) => void;
  onReview: () => void;
  focusNonce: number;
  expanded: boolean;
  onToggleExpanded: () => void;
}

const CAMERAS: { id: CameraView; label: string; icon: typeof Box }[] = [
  { id: "3d", label: "3D", icon: Box },
  { id: "top", label: "Top", icon: Grid2X2 },
  { id: "front", label: "Front", icon: PanelTop },
];

export default function ModelViewer({
  result, elements, statuses, pins, selectedId, selectedFindings, selectedPendingCount, onSelect, onReview,
  focusNonce, expanded, onToggleExpanded,
}: ModelViewerProps) {
  const { meshes, spaceMeshes, building, bounds } = result;
  const containerRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<ViewerScene | null>(null);
  const searchButton = useRef<HTMLButtonElement>(null);
  const onSelectRef = useRef(onSelect);
  const [webglAvailable] = useState(isWebGLAvailable);
  const [contextLost, setContextLost] = useState(false);
  const [viewMode, setViewMode] = useState<ViewMode>("design");
  const colourMode = statuses === null ? "design" : viewMode;
  const [cutPercent, setCutPercent] = useState(100);
  const [showRooms, setShowRooms] = useState(false);
  const [showPins, setShowPins] = useState(true);
  const [searchOpen, setSearchOpen] = useState(false);
  const name = building.building?.name || building.projectName || result.fileName;
  const exploredElements = useMemo(() => [...meshes, ...spaceMeshes].flatMap((mesh) => {
    const element = elements.get(mesh.elementId);
    return element ? [element] : [];
  }).sort((a, b) => Number(b.ifcType === "IfcSpace") - Number(a.ifcType === "IfcSpace") || a.label.localeCompare(b.label)), [elements, meshes, spaceMeshes]);
  const selection = selectedId ? elements.get(selectedId) : undefined;
  const selectedType = selection?.ifcType ?? (selectedId && meshes.find((mesh) => mesh.elementId === selectedId)?.ifcType);
  const height = (bounds.max[2] - bounds.min[2]) / 1000;
  const cutLabel = cutPercent === 100 ? "Whole model" : `${(height * cutPercent / 100).toFixed(2)} m above base`;

  useEffect(() => { onSelectRef.current = onSelect; }, [onSelect]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container || !webglAvailable) return;
    const scene = new ViewerScene(container, {
      onPick: (id) => onSelectRef.current(id),
      onPickPin: (id) => onSelectRef.current(id, { focus: true }),
      onContextLost: () => setContextLost(true),
      onContextRestored: () => setContextLost(false),
      onSectionChange: setCutPercent,
    });
    sceneRef.current = scene;
    return () => { scene.dispose(); sceneRef.current = null; };
  }, [webglAvailable]);

  useEffect(() => { sceneRef.current?.setModel(meshes, spaceMeshes); }, [meshes, spaceMeshes]);
  useEffect(() => { sceneRef.current?.setStatuses(statuses); }, [statuses, meshes, spaceMeshes]);
  useEffect(() => { sceneRef.current?.setViewMode(colourMode); }, [colourMode]);
  useEffect(() => { sceneRef.current?.setShowRooms(showRooms); }, [showRooms]);
  useEffect(() => { sceneRef.current?.setSectionFraction(cutPercent / 100); }, [cutPercent, meshes, spaceMeshes]);
  useEffect(() => { sceneRef.current?.setPins(showPins ? pins : []); }, [pins, showPins, meshes, spaceMeshes]);
  useEffect(() => { sceneRef.current?.setSelected(selectedId); }, [selectedId, meshes, spaceMeshes]);
  useEffect(() => { if (focusNonce > 0) sceneRef.current?.focusSelected(); }, [focusNonce]);

  function closeSearch() {
    setSearchOpen(false);
    searchButton.current?.focus();
  }

  if (!webglAvailable) {
    return (
      <div className="p-6">
        <Alert variant="destructive" role="alert">
          <AlertTitle>3D view unavailable</AlertTitle>
          <AlertDescription>This browser could not start WebGL. Use Review and Coverage to inspect the results.</AlertDescription>
        </Alert>
      </div>
    );
  }

  return (
    <div className="flex h-full min-h-0 flex-col" onKeyDown={(event) => {
      if (event.key !== "Escape") return;
      if (searchOpen) closeSearch();
      else if (expanded) onToggleExpanded();
      else if (selectedId) onSelect(null);
    }}>
      <header className="flex shrink-0 items-center gap-2 border-b bg-background px-3 py-2.5 sm:px-4">
        <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-sky-100 text-sky-900 dark:bg-sky-900/40 dark:text-sky-200"><Box className="size-4" aria-hidden="true" /></span>
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-sm font-semibold" title={name}>{name}</h2>
          <p className="text-xs text-muted-foreground">{result.schema} · {building.storeys.length} {building.storeys.length === 1 ? "storey" : "storeys"} · {building.spaces.length} {building.spaces.length === 1 ? "room" : "rooms"}</p>
        </div>
        <Button variant="outline" size="sm" aria-pressed={expanded} onClick={onToggleExpanded}>
          {expanded ? <Minimize2 aria-hidden="true" /> : <Maximize2 aria-hidden="true" />}
          {expanded ? "Exit expanded view" : "Expand view"}
        </Button>
      </header>

      <div className="flex shrink-0 flex-wrap items-center gap-x-2 gap-y-1.5 border-b bg-background px-3 py-2">
        <div className="flex items-center gap-0.5 rounded-lg bg-muted p-0.5" role="group" aria-label="Camera views">
          {CAMERAS.map(({ id, label, icon: Icon }) => (
            <Button key={id} type="button" size="xs" variant="ghost" className="gap-1 hover:bg-background" onClick={() => sceneRef.current?.fitToModel(id)}>
              <Icon aria-hidden="true" />{label}
            </Button>
          ))}
        </div>
        <Button variant="outline" size="xs" ref={searchButton} aria-expanded={searchOpen} onClick={() => searchOpen ? closeSearch() : setSearchOpen(true)}>
          <Search aria-hidden="true" />Find
        </Button>
        {statuses !== null && (
          <select className="max-w-full rounded-md border bg-background px-1.5 py-1 text-xs" aria-label="Model colour mode"
            value={viewMode} onChange={(event) => setViewMode(event.target.value as ViewMode)}>
            <option value="design">Design colours</option>
            <option value="compliance">Check status colours</option>
          </select>
        )}
        {spaceMeshes.length > 0 && <Button variant={showRooms ? "secondary" : "ghost"} size="xs" aria-pressed={showRooms} onClick={() => setShowRooms(!showRooms)}>Room volumes</Button>}
        {pins.length > 0 && <Button variant={showPins ? "secondary" : "ghost"} size="xs" aria-pressed={showPins} onClick={() => setShowPins(!showPins)}>Pins <span className="tabular-nums text-muted-foreground">{pins.length}</span></Button>}
        {!expanded && (
          <div className="ml-auto flex gap-1 lg:hidden">
            <Button asChild variant="ghost" size="xs"><a href="#model-input">Model files</a></Button>
            <Button variant="ghost" size="xs" onClick={onReview}>Results</Button>
          </div>
        )}
      </div>

      <div className="relative min-h-[24rem] flex-1 bg-gradient-to-b from-sky-50 via-slate-50 to-slate-200 dark:from-slate-950 dark:via-slate-900 dark:to-slate-800 lg:min-h-0">
        <div ref={containerRef} className="absolute inset-0" />
        {searchOpen && <ModelExplorer elements={exploredElements} onClose={closeSearch} onLocate={(id) => { onSelect(id, { focus: true }); closeSearch(); }} />}
        <div className="absolute right-3 top-3 z-10 flex gap-1 rounded-lg border bg-background/95 p-1 shadow-sm" role="group" aria-label="Zoom and framing">
          <Button variant="ghost" size="icon-sm" title="Zoom in" aria-label="Zoom in" onClick={() => sceneRef.current?.zoom(0.8)}><Plus aria-hidden="true" /></Button>
          <Button variant="ghost" size="icon-sm" title="Zoom out" aria-label="Zoom out" onClick={() => sceneRef.current?.zoom(1.25)}><Minus aria-hidden="true" /></Button>
          <Button variant="ghost" size="icon-sm" title="Fit to model" aria-label="Fit to model" onClick={() => sceneRef.current?.fitToModel()}><Focus aria-hidden="true" /></Button>
        </div>
        {!searchOpen && selectedId && selectedType && (
          <div className="absolute bottom-3 right-3 left-3 z-10 max-w-sm sm:left-auto sm:w-[min(20rem,calc(100%-1.5rem))]">
            <ModelInspector element={selection} ifcType={selectedType} findings={selectedFindings} pending={selectedPendingCount}
              pins={pins} onLocate={(id) => onSelect(id, { focus: true })} onClear={() => onSelect(null)} onReview={onReview} />
          </div>
        )}
        {contextLost && (
          <div className="absolute inset-0 z-30 grid place-items-center bg-background/80 p-6" role="alert">
            <p className="max-w-xs text-center text-sm">The 3D view is recovering from a graphics interruption. Reload the page if it does not recover.</p>
          </div>
        )}
      </div>

      <footer className="shrink-0 space-y-2 border-t bg-background px-3 py-2.5 sm:px-4">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
          <label htmlFor="model-section" className="text-xs font-semibold">Section cut</label>
          <input id="model-section" type="range" min={5} max={100} step={1} value={cutPercent}
            aria-valuetext={cutLabel} onChange={(event) => setCutPercent(Number(event.target.value))}
            className="min-w-20 flex-1 accent-sky-700 dark:accent-sky-400" />
          <Badge variant="outline" className="tabular-nums">{cutLabel}</Badge>
          {cutPercent < 100 && <Button size="xs" variant="ghost" onClick={() => setCutPercent(100)}>Clear cut</Button>}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          {(statuses !== null || showRooms) && <ViewerLegend mode={colourMode} showRooms={showRooms} hasFindings={pins.length > 0} />}
          <p className="text-xs text-muted-foreground"><span className="pointer-coarse:hidden">Drag to orbit · Scroll to zoom · Right-drag to pan</span><span className="hidden pointer-coarse:inline">Drag to orbit · Pinch to zoom</span></p>
        </div>
      </footer>
    </div>
  );
}
