/**
 * Web Worker entry: runs loadIfc off the page's thread. Receives one "load" request, answers with progress messages and then
 * "done" (with the meshes moved, not copied) or "error". The page terminates the worker afterwards, which frees all of its WASM memory.
 */
import { loadIfc } from "./load-ifc";
import { collectTransferables, type WorkerRequest, type WorkerResponse } from "./worker-protocol";

// tsconfig targets the DOM, not the worker scope, so describe the few members we use.
const scope = self as unknown as {
  onmessage: ((event: MessageEvent<WorkerRequest>) => void) | null;
  postMessage(message: WorkerResponse, transfer?: Transferable[]): void;
};

scope.onmessage = async (event) => {
  const request = event.data;
  if (request.type !== "load") return;
  try {
    const result = await loadIfc(new Uint8Array(request.bytes), request.fileName, {
      wasmPath: request.wasmPath,
      yieldBetweenStages: false, // no UI here to repaint
      onProgress: (stage, fraction) => scope.postMessage({ type: "progress", stage, fraction }),
    });
    scope.postMessage({ type: "done", result }, collectTransferables(result));
  } catch (error) {
    scope.postMessage({
      type: "error",
      name: error instanceof Error ? error.name : "Error",
      message: error instanceof Error ? error.message : String(error),
    });
  }
};
