/**
 * Integration tests: run the real web-ifc WASM (Node build) on real and hand-made IFC files.
 * They check the facts the whole project relies on: units, axes, schemas and graceful failure.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { computeBounds } from "./geometry";
import { explainLoadFailure, IfcLoadError, loadIfc } from "./load-ifc";
import { collectTransferables } from "./worker-protocol";

const fixture = (name: string) => new Uint8Array(readFileSync(path.join(__dirname, "__fixtures__", name)));
const sample = (name: string) => new Uint8Array(readFileSync(path.join(process.cwd(), "public", "samples", name)));
const text = (s: string) => new TextEncoder().encode(s);

function size(meshes: Parameters<typeof computeBounds>[0]) {
  const b = computeBounds(meshes)!;
  return b.max.map((v, i) => v - b.min[i]);
}

describe("loadIfc: units and axes (hand-made fixtures)", () => {
  it("returns IFC axes in millimetres for a file declared in millimetres", async () => {
    const result = await loadIfc(fixture("box-mm.ifc"), "box-mm.ifc", { coordinateToOrigin: false });
    expect(result.meshes).toHaveLength(1);
    const b = computeBounds(result.meshes)!;
    // x 0..2000, y 5000..6000, z 7000..10000 (Z is up, so the box is 3000 tall)
    expect(b.min[0]).toBeCloseTo(0, 0);
    expect(b.max[0]).toBeCloseTo(2000, 0);
    expect(b.min[1]).toBeCloseTo(5000, 0);
    expect(b.max[1]).toBeCloseTo(6000, 0);
    expect(b.min[2]).toBeCloseTo(7000, 0);
    expect(b.max[2]).toBeCloseTo(10000, 0);
  });

  it("converts a file declared in FEET to millimetres (2000 ft = 609 600 mm)", async () => {
    const result = await loadIfc(fixture("box-feet.ifc"), "box-feet.ifc", { coordinateToOrigin: false });
    const [dx, dy, dz] = size(result.meshes);
    expect(dx).toBeCloseTo(2000 * 304.8, -1);
    expect(dy).toBeCloseTo(1000 * 304.8, -1);
    expect(dz).toBeCloseTo(3000 * 304.8, -1);
  });

  it("keeps sizes but shifts position when coordinateToOrigin is on", async () => {
    const result = await loadIfc(fixture("box-mm.ifc"), "box-mm.ifc", { coordinateToOrigin: true });
    const [dx, dy, dz] = size(result.meshes);
    expect([dx, dy, dz].map(Math.round)).toEqual([2000, 1000, 3000]);
  });
});

describe("loadIfc: bundled sample files", () => {
  const cases = [
    { file: "simple-building-architecture-ifc4.ifc", schema: "IFC4", width: 38542, height: 7000, type: "IfcWall" },
    { file: "simple-building-architecture-ifc4x3.ifc", schema: "IFC4X3", width: 38542, height: 7000, type: "IfcWall" },
    { file: "wall-with-opening-and-window-ifc4.ifc", schema: "IFC4", width: 3000, height: 2000, type: "IfcWall" },
  ];
  for (const c of cases) {
    it(`${c.file}: right schema, size and element types`, async () => {
      const result = await loadIfc(sample(c.file), c.file, { coordinateToOrigin: false });
      expect(result.schema.startsWith(c.schema)).toBe(true);
      const [dx, , dz] = size(result.meshes);
      expect(dx).toBeCloseTo(c.width, -1);
      expect(dz).toBeCloseTo(c.height, -1); // Z is up
      expect(result.stats.countsByType[c.type]).toBeGreaterThan(0);
      expect(result.stats.triangleCount).toBeGreaterThan(0);
    });
  }

  it("duplex-apartment-ifc2x3.ifc (metre-based file): a two-storey building is a few metres tall, not 1000x off", async () => {
    const result = await loadIfc(sample("duplex-apartment-ifc2x3.ifc"), "duplex.ifc");
    expect(result.schema).toBe("IFC2X3");
    const [dx, dy, dz] = size(result.meshes);
    expect(dz).toBeGreaterThan(5000);
    expect(dz).toBeLessThan(12000);
    expect(Math.max(dx, dy)).toBeLessThan(40000);
    expect(result.stats.countsByType["IfcDoor"]).toBeGreaterThan(0);
    expect(result.stats.countsByType["IfcWindow"]).toBeGreaterThan(0);
  });
});

describe("loadIfc: bad input fails with a friendly IfcLoadError", () => {
  it("rejects text that is not IFC", async () => {
    await expect(loadIfc(text("this is not an IFC file at all"), "junk.ifc")).rejects.toBeInstanceOf(IfcLoadError);
  });

  it("rejects random binary data", async () => {
    const noise = new Uint8Array(4096).map((_, i) => (i * 37) % 251);
    await expect(loadIfc(noise, "noise.ifc")).rejects.toBeInstanceOf(IfcLoadError);
  });

  it("rejects a valid STEP file that contains no geometry", async () => {
    const empty = "ISO-10303-21;\nHEADER;\nFILE_SCHEMA(('IFC4'));\nENDSEC;\nDATA;\nENDSEC;\nEND-ISO-10303-21;\n";
    await expect(loadIfc(text(empty), "empty.ifc")).rejects.toBeInstanceOf(IfcLoadError);
  });

  it("rejects a truncated real file instead of crashing", async () => {
    const full = sample("duplex-apartment-ifc2x3.ifc");
    const truncated = full.slice(0, 5000);
    await expect(loadIfc(truncated, "truncated.ifc")).rejects.toBeInstanceOf(IfcLoadError);
  });
});

describe("explainLoadFailure", () => {
  it("turns WebAssembly memory failures into a plain message about file size", () => {
    for (const error of [new Error("Aborted(OOM)"), new RangeError("Array buffer allocation failed"), new Error("Cannot allocate memory"), new RangeError("Invalid typed array length: 4294967296"), new Error("memory access out of bounds"), "out of memory"]) {
      expect(explainLoadFailure(error)).toMatch(/too large for the memory available to this browser tab/);
    }
  });

  it("gives a generic message for anything else, without leaking internals", () => {
    expect(explainLoadFailure(new Error("TypeError: x is undefined at line 1234"))).toBe("Something went wrong while reading this IFC file.");
    expect(explainLoadFailure(undefined)).toBe("Something went wrong while reading this IFC file.");
  });
});

describe("worker transfer list", () => {
  it("lists every mesh buffer exactly once, so the meshes are MOVED to the page, not copied", async () => {
    const result = await loadIfc(sample("simple-building-architecture-ifc4.ifc"), "s.ifc");
    const buffers = collectTransferables(result);
    expect(buffers.length).toBe((result.meshes.length + result.spaceMeshes.length) * 2);
    expect(new Set(buffers).size).toBe(buffers.length);
  });
});

describe("loadIfc progress", () => {
  it("reports each stage in order, and the geometry stage with a rising fraction", async () => {
    const events: string[] = [];
    const fractions: number[] = [];
    await loadIfc(sample("duplex-apartment-ifc2x3.ifc"), "d.ifc", {
      yieldBetweenStages: false,
      onProgress: (stage, fraction) => {
        if (fraction === undefined) events.push(stage);
        else fractions.push(fraction);
      },
    });
    expect(events).toEqual(["initialising", "parsing", "geometry", "extracting"]);
    expect(fractions.length).toBeGreaterThan(5);
    expect(fractions.every((f, i) => i === 0 || f >= fractions[i - 1])).toBe(true);
    expect(fractions.every((f) => f >= 0 && f <= 1)).toBe(true);
  });
});
