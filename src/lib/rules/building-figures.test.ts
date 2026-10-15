import { describe, expect, it } from "vitest";
import { makeSlab, makeSpace, makeStorey, makeWall, rectangleTriangles } from "@/lib/domain/fixtures/builders";
import { compliantModel } from "@/lib/domain/fixtures/models";
import type { BuildingModel } from "@/lib/domain/types";
import { sampleBytes } from "@/lib/ifc/__fixtures__/sample-files";
import { loadIfc } from "@/lib/ifc/load-ifc";
import { builtUpArea, computeBuildingFigures, coveredArea } from "./building-figures";

describe("coveredArea", () => {
  it("is exact for a rectangle", () => {
    expect(coveredArea([rectangleTriangles(0, 0, 4000, 3000)])).toBe(12_000_000);
  });

  it("counts overlaps once: a finish slab on a structural slab is one floor", () => {
    expect(coveredArea([rectangleTriangles(0, 0, 4000, 3000), rectangleTriangles(0, 0, 4000, 3000)])).toBe(12_000_000);
    expect(coveredArea([rectangleTriangles(0, 0, 4000, 3000), rectangleTriangles(2000, 0, 4000, 3000)])).toBe(18_000_000);
  });

  it("is close for shapes that do not follow the grid, whichever way the triangles wind", () => {
    // Off-grid vertices: within 0.1%. The worst case is an edge near 45 degrees on a small shape, whose cell centres line up with it:
    // about +1% to +2% on a 4.5 m2 triangle, and less on a floor-sized one.
    const triangle = [0, 0, 7000, 1234, 2500, 6100];
    const exact = Math.abs(7000 * 6100 - 2500 * 1234) / 2;
    expect(Math.abs(coveredArea([triangle]) / exact - 1)).toBeLessThan(0.001);
    expect(coveredArea([[0, 0, 2500, 6100, 7000, 1234]])).toBe(coveredArea([triangle]));
  });

  it("is zero for nothing, and ignores degenerate triangles", () => {
    expect(coveredArea([])).toBe(0);
    expect(coveredArea([[0, 0, 1000, 0, 2000, 0]])).toBe(0);
  });
});

/** Basement at -3000, ground at 0, first floor at 3000. Ground floor walls start at z = 100; the roof top is at z = 6100. */
function threeStoreys(): BuildingModel {
  const model = compliantModel();
  model.storeys = [makeStorey(1, { name: "Ground", elevationMm: 0 }), makeStorey(2, { name: "First", elevationMm: 3000 }), makeStorey(3, { name: "Basement", elevationMm: -3000 })];
  model.walls = [
    makeWall(900, { storeyId: "1", box: { x: 0, y: 0, z: 100, dx: 10000, dy: 200, dz: 3000 } }),
    makeWall(901, { storeyId: "3", box: { x: 0, y: 0, z: -2900, dx: 10000, dy: 200, dz: 3000 } }),
  ];
  model.slabs = [
    makeSlab(50, { storeyId: "1", box: { x: 0, y: 0, z: 0, dx: 10000, dy: 8000, dz: 100 } }), // 80 m2
    makeSlab(51, { storeyId: "1", box: { x: 0, y: 0, z: 100, dx: 10000, dy: 8000, dz: 20 } }), // finish layer on top: same 80 m2
    makeSlab(52, { storeyId: "2", box: { x: 0, y: 0, z: 3000, dx: 10000, dy: 6000, dz: 100 } }), // 60 m2
    makeSlab(53, { storeyId: "3", predefinedType: "BASESLAB", box: { x: 0, y: 0, z: -3000, dx: 10000, dy: 8000, dz: 100 } }), // 80 m2
    makeSlab(54, { storeyId: "2", predefinedType: "ROOF", box: { x: 0, y: 0, z: 6000, dx: 10000, dy: 8000, dz: 100 } }),
  ];
  model.buildingBounds = { min: { x: 0, y: 0, z: -3000 }, max: { x: 10000, y: 8000, z: 6100 } };
  return model;
}

describe("computeBuildingFigures", () => {
  it("takes ground level from the ground storey's walls and measures height from there to the top", () => {
    const figures = computeBuildingFigures(threeStoreys());
    expect(figures.groundStorey!.name).toBe("Ground");
    expect(figures.groundLevelZ).toBe(100);
    expect(figures.heightMm).toBe(6000); // not 9100: the basement is below ground
  });

  it("measures each storey from its floor slabs, finish layers counted once, roofs ignored", () => {
    const figures = computeBuildingFigures(threeStoreys());
    expect(figures.areaMethod).toBe("slabs");
    const area = (name: string) => figures.storeyAreas.find((a) => a.storeyName === name)!;
    expect(area("Ground")).toMatchObject({ areaMm2: 80_000_000, belowGround: false });
    expect(area("First")).toMatchObject({ areaMm2: 60_000_000, belowGround: false });
    expect(area("Basement")).toMatchObject({ areaMm2: 80_000_000, belowGround: true });
    expect(figures.footprintMm2).toBe(80_000_000);
  });

  it("built-up area leaves basements out unless asked", () => {
    const figures = computeBuildingFigures(threeStoreys());
    expect(builtUpArea(figures, false)).toBe(140_000_000);
    expect(builtUpArea(figures, true)).toBe(220_000_000);
  });

  it("falls back to room areas for EVERY storey when the file has no typed floor slabs, leaving out roof volumes", () => {
    const model = threeStoreys();
    model.slabs = [];
    model.spaces = [
      makeSpace(10, { name: "Living", storeyId: "1", declaredNetFloorAreaMm2: 30_000_000 }),
      makeSpace(11, { name: "Bedroom", storeyId: "1", box: { x: 0, y: 0, z: 100, dx: 4000, dy: 3000, dz: 2700 } }), // 12 m2 from geometry
      makeSpace(12, { name: "Roof space", storeyId: "2", declaredNetFloorAreaMm2: 90_000_000 }),
    ];
    const figures = computeBuildingFigures(model);
    expect(figures.areaMethod).toBe("rooms");
    expect(figures.storeyAreas.find((a) => a.storeyName === "Ground")!.areaMm2).toBe(42_000_000);
    expect(figures.storeyAreas.find((a) => a.storeyName === "First")!.areaMm2).toBe(0);
  });

  it("with slabs in the file, a storey without a floor slab has no floor area (its rooms are not used instead)", () => {
    const model = threeStoreys();
    model.slabs = model.slabs.filter((s) => s.storeyId !== "2");
    model.spaces = [makeSpace(12, { name: "Roof space", storeyId: "2", declaredNetFloorAreaMm2: 90_000_000 })];
    expect(computeBuildingFigures(model).storeyAreas.find((a) => a.storeyName === "First")!.areaMm2).toBe(0);
  });

  it("knows nothing when storeys have no elevation or the model has no fabric: height and footprint stay null", () => {
    const model = threeStoreys();
    model.storeys = model.storeys.map((s) => ({ ...s, elevationMm: null }));
    const figures = computeBuildingFigures(model);
    expect(figures.groundStorey).toBeNull();
    expect(figures.heightMm).toBeNull();
    expect(figures.footprintMm2).toBeNull();
    expect(figures.storeyAreas.every((a) => !a.belowGround)).toBe(true);

    const empty = threeStoreys();
    empty.buildingBounds = null;
    expect(computeBuildingFigures(empty).heightMm).toBeNull();
  });
});

describe("real sample: duplex apartment", () => {
  it("gives plausible figures: about 6.6 m tall, two floors of slab area, nothing on the foundation or roof storeys", async () => {
    const { building } = await loadIfc(sampleBytes("duplex-apartment-ifc2x3.ifc"), "duplex");
    const figures = computeBuildingFigures(building);
    expect(figures.groundStorey!.name).toBe("Level 1");
    expect(figures.heightMm!).toBeCloseTo(6762 - 127, -1);
    expect(figures.areaMethod).toBe("slabs");
    const area = (name: string) => figures.storeyAreas.find((a) => a.storeyName === name)!;
    expect(area("T/FDN")).toMatchObject({ areaMm2: 0, belowGround: true });
    expect(area("Roof").areaMm2).toBe(0);
    // The slabs come in mirrored pairs plus finish layers; the covered area is far less than their sum.
    const level1Sum = building.slabs.filter((s) => s.storeyId === figures.groundStorey!.id).reduce((sum, s) => sum + (s.geometryDims?.footprintAreaMm2 ?? 0), 0);
    expect(area("Level 1").areaMm2).toBeLessThan(level1Sum * 0.8);
    // ...and at least the area of the rooms on that floor (slabs also cover the walls)
    const level1Rooms = building.spaces.filter((s) => s.storeyId === figures.groundStorey!.id).reduce((sum, s) => sum + s.geometryDims!.footprintAreaMm2!, 0);
    expect(area("Level 1").areaMm2).toBeGreaterThan(level1Rooms);
  }, 60_000);
});
