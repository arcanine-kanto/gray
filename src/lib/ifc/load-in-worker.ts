/**
 * Page-side wrapper: load an IFC file in a Web Worker, with progress and real cancellation.
 *
 *   const controller = new AbortController();
 *   const result = await loadIfcInWorker(buffer, "house.ifc", { wasmPath: "/wasm/", signal: controller.signal, onProgress });
 *   controller.abort();   // from elsewhere: kills the worker immediately and rejects with an AbortError
 *
 * If this browser has no Worker (very old, or a test environment), the file is loaded on the page's own thread instead.
 */
import type { LoadedIfc, LoadStage } from "./load-ifc";
import { explainLoadFailure, IfcLoadError } from "./load-ifc";
import type { WorkerRequest, WorkerResponse } from "./worker-protocol";

export interface WorkerLoadOptions {
  wasmPath: string;
  onProgress?: (stage: LoadStage, fraction?: number) => void;
  /** Aborting terminates the worker at once and rejects with an AbortError. */
  signal?: AbortSignal;
}

export const isAbortError = (error: unknown): boolean => error instanceof Error && error.name === "AbortError";

const abortError = () => new DOMException("The load was cancelled.", "AbortError");

export function loadIfcInWorker(buffer: ArrayBuffer, fileName: string, options: WorkerLoadOptions): Promise<LoadedIfc> {
  const { wasmPath, onProgress, signal } = options;
  if (signal?.aborted) return Promise.reject(abortError());

  if (typeof Worker === "undefined") {
    // No worker support: do the work here (the UI will freeze while it runs, but the file still loads).
    return import("./load-ifc").then(({ loadIfc }) => loadIfc(new Uint8Array(buffer), fileName, { wasmPath, onProgress }));
  }

  return new Promise<LoadedIfc>((resolve, reject) => {
    // The bundler turns this exact expression into a separate worker file (including web-ifc), so the page's own script stays small.
    const worker = new Worker(new URL("./load-ifc.worker.ts", import.meta.url), { type: "module" });
    const finish = (settle: () => void) => {
      signal?.removeEventListener("abort", onAbort);
      worker.terminate(); // frees the worker's WASM memory straight away
      settle();
    };
    const onAbort = () => finish(() => reject(abortError()));
    signal?.addEventListener("abort", onAbort, { once: true });

    worker.onmessage = (event: MessageEvent<WorkerResponse>) => {
      const message = event.data;
      if (message.type === "progress") onProgress?.(message.stage, message.fraction);
      else if (message.type === "done") finish(() => resolve(message.result));
      else finish(() => reject(message.name === "IfcLoadError" ? new IfcLoadError(message.message) : new Error(message.message)));
    };
    // The worker itself crashed (could not start, or ran out of memory before it could report).
    worker.onerror = (event) => {
      event.preventDefault();
      finish(() => reject(new IfcLoadError(explainLoadFailure(event.error ?? event.message))));
    };
    worker.onmessageerror = () => finish(() => reject(new IfcLoadError("The result could not be received from the IFC reader.")));

    const request: WorkerRequest = { type: "load", bytes: buffer, fileName, wasmPath };
    worker.postMessage(request, [buffer]); // move the file's bytes to the worker: no copy
  });
}
