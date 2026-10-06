/**
 * Cheap checks run on a chosen file BEFORE we hand it to the IFC parser.
 * Pure functions (no File/DOM access) so they are trivial to unit-test.
 *
 * Why check at all: web-ifc will happily try to parse any bytes we give it, and a wrong
 * or huge file shows up as a frozen tab or a cryptic WASM error. A friendly message
 * up front is a much better demo.
 */

/** Soft limit. IFC is parsed in browser memory (WASM is 32-bit), so very large files fail anyway. Tuned in Phase 7. */
export const MAX_FILE_BYTES = 250 * 1024 * 1024;

/** Every IFC file in STEP format starts with this marker (ISO 10303-21). */
const STEP_MAGIC = "ISO-10303-21";

export type FileCheck = { ok: true } | { ok: false; error: string };

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/**
 * @param meta   name and size from the File object
 * @param header the first few dozen characters of the file, decoded as text
 */
export function checkIfcFile(meta: { name: string; size: number }, header: string): FileCheck {
  const lowerName = meta.name.toLowerCase();

  if (lowerName.endsWith(".ifczip") || lowerName.endsWith(".ifcxml")) {
    return { ok: false, error: "Only plain .ifc (STEP) files are supported. Please export or unzip to .ifc." };
  }
  if (!lowerName.endsWith(".ifc")) {
    return { ok: false, error: "This is not an .ifc file. Please choose a file with the .ifc extension." };
  }
  if (meta.size === 0) {
    return { ok: false, error: "The file is empty." };
  }
  if (meta.size > MAX_FILE_BYTES) {
    return {
      ok: false,
      error: `The file is ${formatBytes(meta.size)}, above the ${formatBytes(MAX_FILE_BYTES)} limit this browser tool can handle. Try exporting a smaller model (e.g. one building or discipline).`,
    };
  }
  // Strip an optional UTF-8 byte-order mark and leading whitespace before looking for the marker.
  const start = header.replace(/^﻿/, "").trimStart();
  if (!start.startsWith(STEP_MAGIC)) {
    return { ok: false, error: "This file does not look like an IFC model (missing the ISO-10303-21 header)." };
  }
  return { ok: true };
}
