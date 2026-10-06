import { describe, expect, it } from "vitest";
import { boxMesh } from "@/lib/domain/fixtures/meshes";
import { computeMeshMetrics } from "@/lib/ifc/geometry-dims";
import { createDemoModel } from "./demo-model";
import { indexElements } from "./element-index";
import { defaultRuleDefinitions, runRules } from "./rules";

describe("demo model", () => {
  const demo = createDemoModel();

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

  it("running the rules on the demo gives its nine planted violations on five elements", () => {
    const report = runRules(demo.building, defaultRuleDefinitions(), "t");
    expect(report.violations).toHaveLength(9);
    expect([...new Set(report.violations.map((v) => v.elementId))].sort()).toEqual(["12", "13", "22", "23", "40"]);
  });

  it("every violating element can be drawn (it has a mesh) so it can be highlighted", () => {
    const report = runRules(demo.building, defaultRuleDefinitions(), "t");
    const drawn = new Set([...demo.meshes, ...demo.spaceMeshes].map((m) => m.elementId));
    for (const v of report.violations) expect(drawn.has(v.elementId)).toBe(true);
  });

  it("is a fresh object each time", () => {
    const a = createDemoModel();
    a.building.doors[0].declaredWidthMm = 1;
    expect(createDemoModel().building.doors[0].declaredWidthMm).not.toBe(1);
  });
});

describe("element index", () => {
  it("looks up name, type, GlobalId and storey name for any element", () => {
    const index = indexElements(createDemoModel().building);
    expect(index.get("22")).toEqual({ id: "22", name: "Bedroom 2 door", ifcType: "IfcDoor", ifcGlobalId: "GID-22", storeyName: "Ground floor" });
    expect(index.get("nope")).toBeUndefined();
  });
});
