/**
 * Parser layer entry point: IFC bytes in, renderable meshes out.
 *
 * This is the ONLY place (together with geometry.ts) that talks to web-ifc. It is browser-only in
 * production (WASM runs in the user's tab; the file never leaves the machine) but also runs in Node,
 * which is how the integration tests exercise it on the real sample files.
 *
 * The whole job is done in one pass and the web-ifc model is CLOSED before returning. The result is plain
 * typed arrays, so the viewer needs no web-ifc and there is nothing left to leak in WASM memory.
 *
 * Kept as a single async function with transferable output so it can move into a Web Worker later
 * if large files freeze the UI (measurements are in docs/PHASE-2-REPORT.md).
 */
import { IFCSPACE, IfcAPI, LogLevel } from "web-ifc";
import type { BuildingModel, ElementMesh, ExtractionReport } from "@/lib/domain/types";
import { extractBuildingModel } from "./extract";
import { computeBounds, ElementGeometryBuilder, type Bounds, type Rgba } from "./geometry";
import { createWebIfcReader } from "./reader";

export type LoadStage = "initialising" | "parsing" | "geometry" | "extracting";

export interface LoadOptions {
  /**
   * Browser: URL folder that serves web-ifc.wasm, e.g. "/wasm/" (see scripts/copy-wasm.mjs).
   * Node (tests): leave undefined and web-ifc finds its own .wasm.
   */
  wasmPath?: string;
  /**
   * Shift the model to the origin. Default true: georeferenced models can sit millions of units from (0,0,0),
   * and 32-bit floats (GPU, Float32Array) would then jitter. Sizes are unaffected; absolute positions are.
   * Never compare geometry coordinates with elevations read from IFC properties.
   */
  coordinateToOrigin?: boolean;
  /** Called when a new stage starts (after the UI has had a chance to repaint). */
  onProgress?: (stage: LoadStage) => void;
}

export interface LoadStats {
  elementCount: number;
  triangleCount: number;
  /** Time spent in web-ifc OpenModel (parsing the STEP text). */
  parseMs: number;
  /** Time spent streaming geometry and merging it into meshes. */
  geometryMs: number;
  /** Time spent reading properties and building the normalized building model. */
  extractMs: number;
  /** IFC type name -> number of drawable elements, e.g. { IfcWall: 12 }. */
  countsByType: Record<string, number>;
}

export interface LoadedIfc {
  fileName: string;
  /** e.g. "IFC2X3", "IFC4", "IFC4X3_ADD2" */
  schema: string;
  /** Drawable elements (walls, doors, slabs...). Spaces are NOT here: they would fill every room and hide the building. */
  meshes: ElementMesh[];
  /** Geometry of the IfcSpaces, kept apart so the viewer can show or hide rooms. web-ifc skips spaces unless asked. */
  spaceMeshes: ElementMesh[];
  /** The normalized model the rule engine works on (plain objects, millimetres). */
  building: BuildingModel;
  /** What was found and what was missing while building it. */
  report: ExtractionReport;
  /** Bounding box of all geometry, mm, IFC axes (origin-shifted when coordinateToOrigin is on). */
  bounds: Bounds;
  stats: LoadStats;
}

/** An error whose message is safe to show to the user. */
export class IfcLoadError extends Error {
  constructor(message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = "IfcLoadError";
  }
}

/** Let the browser repaint (so a "loading" state is visible) before a long synchronous WASM call blocks the tab. */
function yieldToBrowser(): Promise<void> {
  return new Promise((resolve) => {
    if (typeof requestAnimationFrame === "function") requestAnimationFrame(() => setTimeout(resolve, 0));
    else setTimeout(resolve, 0);
  });
}

export async function loadIfc(bytes: Uint8Array, fileName: string, options: LoadOptions = {}): Promise<LoadedIfc> {
  const { wasmPath, coordinateToOrigin = true, onProgress } = options;
  const api = new IfcAPI();
  let modelId: number | null = null;

  try {
    onProgress?.("initialising");
    await yieldToBrowser();
    try {
      if (wasmPath) api.SetWasmPath(wasmPath, true); // absolute: fetched from <wasmPath>web-ifc.wasm
      await api.Init(undefined, true); // true = single-threaded build: needs no special cross-origin headers
      api.SetLogLevel(LogLevel.LOG_LEVEL_ERROR); // web-ifc is chatty at its default level
    } catch (cause) {
      throw new IfcLoadError(
        "The IFC engine (WebAssembly) could not be started. Check your connection, reload the page and try again.",
        { cause },
      );
    }

    onProgress?.("parsing");
    await yieldToBrowser();
    const parseStart = performance.now();
    try {
      modelId = api.OpenModel(bytes, { COORDINATE_TO_ORIGIN: coordinateToOrigin });
    } catch (cause) {
      throw new IfcLoadError("This file could not be read as an IFC model. It may be corrupted or truncated.", { cause });
    }
    const parseMs = performance.now() - parseStart;
    if (api.GetAllLines(modelId).size() === 0) {
      throw new IfcLoadError("No IFC data was found in this file. It may be corrupted, truncated or not an IFC model.");
    }
    const schema = api.GetModelSchema(modelId) || "UNKNOWN";

    onProgress?.("geometry");
    await yieldToBrowser();
    const geometryStart = performance.now();
    const openModelId = modelId;
    const typeNameByCode = new Map<number, string>();
    const typeName = (code: number): string => {
      let name = typeNameByCode.get(code);
      if (name === undefined) {
        name = api.GetNameFromTypeCode(code);
        typeNameByCode.set(code, name);
      }
      return name;
    };

    /** Stream meshes (all drawable types, or only `types`), one merged mesh per element. */
    const streamMeshes = (types: number[] | null): ElementMesh[] => {
      const result: ElementMesh[] = [];
      const onMesh = (flatMesh: Parameters<Parameters<typeof api.StreamAllMeshes>[1]>[0]) => {
        const builder = new ElementGeometryBuilder();
        const placed = flatMesh.geometries;
        for (let i = 0; i < placed.size(); i++) {
          const placement = placed.get(i);
          const geometry = api.GetGeometry(openModelId, placement.geometryExpressID);
          try {
            // These are views into WASM memory: the builder copies them before the geometry is freed below.
            const vertices = api.GetVertexArray(geometry.GetVertexData(), geometry.GetVertexDataSize());
            const indices = api.GetIndexArray(geometry.GetIndexData(), geometry.GetIndexDataSize());
            const color: Rgba = [placement.color.x, placement.color.y, placement.color.z, placement.color.w];
            builder.addPlacedGeometry(vertices, indices, placement.flatTransformation, color);
          } finally {
            geometry.delete();
          }
        }
        // Note: we deliberately do not call flatMesh.delete(). The typings declare it, but at runtime (0.0.78)
        // the object passed to this callback has no such method and calling it throws.
        const built = builder.build();
        if (!built) return; // element without triangles (geometry web-ifc could not build)
        result.push({
          elementId: String(flatMesh.expressID),
          expressId: flatMesh.expressID,
          ifcType: typeName(api.GetLineType(openModelId, flatMesh.expressID) as number), // typed `any` upstream
          ...built,
        });
      };
      if (types) api.StreamAllMeshesWithTypes(openModelId, types, onMesh);
      else api.StreamAllMeshes(openModelId, onMesh);
      return result;
    };

    const meshes = streamMeshes(null);
    const spaceMeshes = streamMeshes([IFCSPACE]);
    const countsByType: Record<string, number> = {};
    let triangleCount = 0;
    for (const mesh of meshes) {
      countsByType[mesh.ifcType] = (countsByType[mesh.ifcType] ?? 0) + 1;
      triangleCount += mesh.indices.length / 3;
    }
    const geometryMs = performance.now() - geometryStart;

    if (meshes.length === 0) {
      throw new IfcLoadError(
        "This IFC file loaded but contains no 3D geometry to display (it may hold only data, or geometry this tool cannot read).",
      );
    }

    onProgress?.("extracting");
    await yieldToBrowser();
    const extractStart = performance.now();
    const { building, report } = extractBuildingModel({
      reader: createWebIfcReader(api, openModelId),
      fileName,
      schema,
      meshes: [...meshes, ...spaceMeshes],
    });
    const extractMs = performance.now() - extractStart;

    return {
      fileName,
      schema,
      meshes,
      spaceMeshes,
      building,
      report,
      bounds: computeBounds(meshes) as Bounds, // non-null: we returned above if there were no meshes
      stats: { elementCount: meshes.length, triangleCount, parseMs, geometryMs, extractMs, countsByType },
    };
  } catch (error) {
    if (error instanceof IfcLoadError) throw error;
    throw new IfcLoadError("Something went wrong while reading this IFC file.", { cause: error });
  } finally {
    // Always free WASM memory, success or failure.
    try {
      if (modelId !== null) api.CloseModel(modelId);
      api.Dispose();
    } catch {
      // Nothing useful to do if cleanup itself fails; the instance is discarded anyway.
    }
  }
}
