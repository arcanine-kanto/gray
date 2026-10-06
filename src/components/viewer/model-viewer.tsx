"use client";

import { Maximize2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import type { ElementMesh } from "@/lib/domain/types";
import { isWebGLAvailable, ViewerScene } from "./viewer-scene";

interface ModelViewerProps {
  meshes: readonly ElementMesh[];
}

/**
 * React wrapper around ViewerScene. Client-only: this module is loaded with next/dynamic({ ssr: false })
 * (see app-shell.tsx) because three.js touches `window` and WebGL, which do not exist on the server.
 */
export default function ModelViewer({ meshes }: ModelViewerProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<ViewerScene | null>(null);
  // Safe to touch `document` in an initialiser: this component is client-only (ssr: false).
  const [webglAvailable] = useState(isWebGLAvailable);

  // Create the scene once, dispose it on unmount.
  useEffect(() => {
    const container = containerRef.current;
    if (!container || !webglAvailable) return;
    sceneRef.current = new ViewerScene(container);
    return () => {
      sceneRef.current?.dispose();
      sceneRef.current = null;
    };
  }, [webglAvailable]);

  // Whenever a new model arrives, swap it in (the scene disposes the old one).
  useEffect(() => {
    sceneRef.current?.setModel(meshes);
  }, [meshes, webglAvailable]);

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
      <Button
        variant="secondary"
        size="sm"
        className="absolute top-3 right-3"
        onClick={() => sceneRef.current?.fitToModel()}
      >
        <Maximize2 className="size-4" aria-hidden="true" />
        Fit to model
      </Button>
    </div>
  );
}
