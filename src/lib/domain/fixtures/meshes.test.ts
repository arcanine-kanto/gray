import { legacyScreeningRules } from "@/lib/rules/test-helpers";
import { describe, expect, it } from "vitest";
import { indexElements } from "@/lib/element-index";
import { computeMeshMetrics } from "@/lib/ifc/geometry-dims";
import { runRules } from "@/lib/rules";
import { boxMesh, fixtureMeshes } from "./meshes";
import { nonCompliantModel } from "./models";

/** The non-compliant mock house and its box meshes: test fixtures only (the app ships one real demo, the Duplex apartment). */
describe("non-compliant fixture house with meshes", () => {
  const building = nonCompliantModel();
  const demo = { building, ...fixtureMeshes(building) };

  it("has a mesh for every element that has a box, and keeps spaces apart from drawable meshes", () => {
    const b = demo.building;
    expect(demo.spaceMeshes.map((m) => m.elementId).sort()).toEqual(b.spaces.map((s) => s.id).sort());
    expect(demo.meshes.some((m) => m.ifcType === "IfcSpace")).toBe(false);
    // The store door (24) deliberately has no geometry, so it has no mesh. Everything else does.
    expect(demo.meshes.some((m) => m.elementId === "24")).toBe(false);
    expect(demo.meshes.map((m) => m.elementId)).toEqual(expect.arrayContaining(["20", "22", "23", "30", "40", "900"]));
  });

  it("box meshes measure back to the element's own bounding box and sizes (round trip through the real measuring code)", () => {
    for (const space of demo.building.spaces) {
      const mesh = boxMesh(space);
      if (!mesh) continue;
      const m = computeMeshMetrics(mesh)!;
      expect(m.bbox).toEqual(space.bbox);
      expect(m.dims.footprintAreaMm2).toBeCloseTo(space.geometryDims!.footprintAreaMm2!, 3);
      expect(m.dims.heightMm).toBeCloseTo(space.geometryDims!.heightMm, 3);
    }
  });

  it("running the rules on it gives its nine planted violations on five elements", () => {
    const report = runRules(demo.building, legacyScreeningRules(), "t");
    expect(report.violations).toHaveLength(9);
    expect([...new Set(report.violations.map((v) => v.elementId))].sort()).toEqual(["12", "13", "22", "23", "40"]);
  });

  it("every violating element can be drawn (it has a mesh) so it can be highlighted", () => {
    const report = runRules(demo.building, legacyScreeningRules(), "t");
    const drawn = new Set([...demo.meshes, ...demo.spaceMeshes].map((m) => m.elementId));
    for (const v of report.violations) expect(drawn.has(v.elementId)).toBe(true);
  });

  it("is a fresh object each time", () => {
    const a = nonCompliantModel();
    a.doors[0].declaredWidthMm = 1;
    expect(nonCompliantModel().doors[0].declaredWidthMm).not.toBe(1);
  });
});

describe("element index", () => {
  it("looks up name, type, GlobalId and storey name for any element, and keeps a human name as the label", () => {
    const index = indexElements(nonCompliantModel());
    expect(index.get("22")).toMatchObject({ id: "22", name: "Bedroom 2 door", ifcType: "IfcDoor", ifcGlobalId: "GID-22", storeyName: "Ground floor", label: "Bedroom 2 door" });
    expect(index.get("nope")).toBeUndefined();
  });
});
