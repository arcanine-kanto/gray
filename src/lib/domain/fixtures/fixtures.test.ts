import { describe, expect, it } from "vitest";
import type { BuildingModel } from "../types";
import { boxGeometry } from "./builders";
import { compliantModel, nonCompliantModel } from "./models";

const allElements = (m: BuildingModel) => [...m.storeys, ...m.spaces, ...m.doors, ...m.windows, ...m.stairFlights, ...m.walls];

describe("mock model builders", () => {
  it("boxGeometry reports width as the longer plan side, like the real parser", () => {
    const g = boxGeometry({ x: 10, y: 20, z: 30, dx: 500, dy: 2000, dz: 2700 });
    expect(g.geometryDims).toEqual({ widthMm: 2000, depthMm: 500, heightMm: 2700, footprintAreaMm2: 1_000_000 });
    expect(g.bbox).toEqual({ min: { x: 10, y: 20, z: 30 }, max: { x: 510, y: 2020, z: 2730 } });
  });
});

describe.each([
  ["compliant", compliantModel],
  ["non-compliant", nonCompliantModel],
])("the %s mock house is a well-formed model", (_name, build) => {
  it("has unique element ids and id = String(expressId)", () => {
    const elements = allElements(build());
    expect(new Set(elements.map((e) => e.id)).size).toBe(elements.length);
    for (const e of elements) expect(e.id).toBe(String(e.expressId));
  });

  it("is internally consistent: where a room has both a declared area and a mesh, they agree", () => {
    for (const space of build().spaces) {
      if (space.declaredNetFloorAreaMm2 !== null && space.geometryDims?.footprintAreaMm2) {
        expect(space.declaredNetFloorAreaMm2).toBe(space.geometryDims.footprintAreaMm2);
      }
    }
  });

  it("every window referenced by a room exists", () => {
    const model = build();
    const windowIds = new Set(model.windows.map((w) => w.id));
    for (const space of model.spaces) for (const id of space.boundaryWindowIds ?? []) expect(windowIds.has(id)).toBe(true);
  });

  it("returns a fresh object each time (no shared mutable state between tests)", () => {
    const a = build();
    a.doors[0].declaredWidthMm = 1;
    expect(build().doors[0].declaredWidthMm).not.toBe(1);
  });
});
