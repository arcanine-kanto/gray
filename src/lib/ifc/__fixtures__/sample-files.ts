/** Test helper: bytes of a real IFC file. The bundled demo lives in public/samples; the other third-party files are test-only fixtures. */
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

export function sampleBytes(name: string): Uint8Array {
  const candidates = [path.join(process.cwd(), "public", "samples", name), path.join(process.cwd(), "src", "lib", "ifc", "__fixtures__", "third-party", name)];
  const found = candidates.find((candidate) => existsSync(candidate));
  if (!found) throw new Error(`Sample file "${name}" not found in public/samples or the test fixtures`);
  return new Uint8Array(readFileSync(found));
}
