"use client";

import { Maximize2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import type { ElementMesh } from "@/lib/domain/types";
import { ViewerLegend } from "./viewer-legend";
import { isWebGLAvailable, ViewerScene, type ViewerStatus } from "./viewer-scene";

interface ModelViewerProps {
  meshes: readonly ElementMesh[];
  /** Room volumes. Only shown when a rule evaluated them. */
  spaceMeshes: readonly ElementMesh[];
  /** Compliance status per element id; null = no check run yet (show the file's own colours). */
  statuses: ReadonlyMap<string, ViewerStatus> | null;
  selectedId: string | null;
  onSelect: (elementId: string | null) => void;
  /** Increase this number to make the camera fly to the selected element. */
  focusNonce: number;
}

/**
 * React wrapper around ViewerScene. Client-only: this module is loaded with next/dynamic({ ssr: false })
 * (see app-shell.tsx) because three.js touches `window` and WebGL, which do not exist on the server.
 *
 * The effects below are ORDERED on purpose: scene -> model -> statuses -> selection -> focus. A new model resets
 * statuses and selection inside the scene, so the later effects must re-run after it.
 */
export default function ModelViewer({ meshes, spaceMeshes, statuses, selectedId, onSelect, focusNonce }: ModelViewerProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<ViewerScene | null>(null);
  const onSelectRef = useRef(onSelect);
  // Safe to touch `document` in an initialiser: this component is client-only (ssr: false).
  const [webglAvailable] = useState(isWebGLAvailable);
  const [contextLost, setContextLost] = useState(false);

  // The scene calls the latest onSelect without being re-created when the parent re-renders.
  useEffect(() => {
    onSelectRef.current = onSelect;
  }, [onSelect]);

  // Create the scene once, dispose it on unmount.
  useEffect(() => {
    const container = containerRef.current;
    if (!container || !webglAvailable) return;
    sceneRef.current = new ViewerScene(container, {
      onPick: (id) => onSelectRef.current(id),
      onContextLost: () => setContextLost(true),
      onContextRestored: () => setContextLost(false),
    });
    return () => {
      sceneRef.current?.dispose();
      sceneRef.current = null;
    };
  }, [webglAvailable]);

  // Whenever a new model arrives, swap it in (the scene disposes the old one).
  useEffect(() => {
    sceneRef.current?.setModel(meshes, spaceMeshes);
  }, [meshes, spaceMeshes, webglAvailable]);

  useEffect(() => {
    sceneRef.current?.setStatuses(statuses);
  }, [statuses, meshes, spaceMeshes, webglAvailable]);

  useEffect(() => {
    sceneRef.current?.setSelected(selectedId);
  }, [selectedId, statuses, meshes, spaceMeshes, webglAvailable]);

  useEffect(() => {
    if (focusNonce > 0) sceneRef.current?.focusSelected();
  }, [focusNonce]);

  if (!webglAvailable) {
    return (
      <div className="p-6">
        <Alert variant="destructive" role="alert">
          <AlertTitle>3D view unavailable</AlertTitle>
          <AlertDescription>3D graphics (WebGL) is not available in this browser, so the model cannot be shown.</AlertDescription>
        </Alert>
      </div>
    );
  }

  return (
    <div className="relative h-full min-h-72 bg-muted/40">
      <div ref={containerRef} className="absolute inset-0" />
      <Button variant="secondary" size="sm" className="absolute top-3 right-3" onClick={() => sceneRef.current?.fitToModel()}>
        <Maximize2 className="size-4" aria-hidden="true" />
        Fit to model
      </Button>
      {statuses !== null && <ViewerLegend />}
      {contextLost && (
        <div className="absolute inset-0 flex items-center justify-center bg-background/80 p-6" role="alert">
          <p className="max-w-xs text-center text-sm">The 3D view lost its graphics connection and is trying to recover. If it does not come back, reload the page.</p>
        </div>
      )}
    </div>
  );
}
