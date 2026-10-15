/**
 * Messages between the page and the IFC worker (load-ifc.worker.ts). Plain data only, so it works with structured cloning.
 *
 * Why a worker: parsing and extracting a large IFC file blocks whatever thread it runs on for seconds (measured: about 2 s for 16 MB and 6 s for
 * 43 MB). On the page's own thread that freezes the whole tab; in a worker the page stays alive, can show real progress, and can CANCEL
 * (terminating a worker frees its memory at once).
 */
import type { LoadedIfc, LoadStage } from "./load-ifc";

export type WorkerRequest = {
  type: "load";
  /** The file's bytes. Sent as a transferable: moved to the worker without a copy. */
  bytes: ArrayBuffer;
  fileName: string;
  /** URL folder serving web-ifc.wasm, e.g. "/wasm/". */
  wasmPath: string;
};

export type WorkerResponse =
  | { type: "progress"; stage: LoadStage; fraction?: number }
  | { type: "done"; result: LoadedIfc }
  | { type: "error"; name: string; message: string };

/** The ArrayBuffers of a result's meshes, so they can be MOVED back to the page instead of copied. Each buffer appears once. */
export function collectTransferables(result: LoadedIfc): ArrayBuffer[] {
  const buffers = new Set<ArrayBuffer>();
  for (const mesh of [...result.meshes, ...result.spaceMeshes]) {
    if (mesh.positions.buffer instanceof ArrayBuffer) buffers.add(mesh.positions.buffer);
    if (mesh.indices.buffer instanceof ArrayBuffer) buffers.add(mesh.indices.buffer);
  }
  return [...buffers];
}
