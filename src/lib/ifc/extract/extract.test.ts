/**
 * Integration tests: real web-ifc on (a) the same hand-made building written in millimetres and in feet, and
 * (b) the bundled sample files. They prove the normalized model is right, not merely non-empty.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import type { LoadedIfc } from "../load-ifc";
import { sampleBytes } from "../__fixtures__/sample-files";
import { loadIfc } from "../load-ifc";

const fixture = (name: string) => new Uint8Array(readFileSync(path.join(__dirname, "..", "__fixtures__", name)));
const sample = sampleBytes;

const loadCache = new Map<string, Promise<LoadedIfc>>();
const load = (name: string, bytes: () => Uint8Array) => {
  if (!loadCache.has(name)) loadCache.set(name, loadIfc(bytes(), name));
  return loadCache.get(name)!;
};
const mm = () => load("building-mm.ifc", () => fixture("building-mm.ifc"));
const feet = () => load("building-feet.ifc", () => fixture("building-feet.ifc"));

describe("hand-made building in millimetres", () => {
  it("extracts every element with the declared values, converted to mm", async () => {
    const { building: b } = await mm();
    expect(b.ifcSchema).toBe("IFC2X3");
    expect(b.projectName).toBe("Fixture project");
    expect(b.units).toEqual({ lengthToMm: 1, areaToMm2: 1e6, lengthAssumed: false });

    expect(b.storeys).toHaveLength(1);
    expect(b.storeys[0].elevationMm).toBeCloseTo(150, 6);

    const [door] = b.doors;
    expect(door).toMatchObject({ name: "D1", declaredWidthMm: 900, declaredHeightMm: 2100, isExternal: true });
    const [window] = b.windows;
    expect(window).toMatchObject({ name: "W1", declaredWidthMm: 1200, declaredHeightMm: 1000 });
    const [flight] = b.stairFlights;
    expect(flight).toMatchObject({ name: "Flight 1", riserCount: 10, declaredRiserHeightMm: 175, declaredTreadLengthMm: 250 });
  });

  it("keeps declared values and geometry values separate (the rules choose between them)", async () => {
    const { building: b } = await mm();
    expect(b.doors[0].declaredWidthMm).toBe(900); // declared in the file
    expect(b.doors[0].geometryDims!.widthMm).toBeCloseTo(1000, 1); // measured from the mesh: deliberately different
    expect(b.doors[0].geometryDims!.depthMm).toBeCloseTo(50, 1);
    expect(b.doors[0].geometryDims!.heightMm).toBeCloseTo(2100, 1);
  });

  it("reads room quantities, leaves absent ones null, and measures the room from geometry too", async () => {
    const { building: b } = await mm();
    const [space] = b.spaces;
    expect(space.classificationText).toBe("R1 Bedroom");
    expect(space.declaredNetFloorAreaMm2).toBeCloseTo(12_000_000, 0);
    expect(space.declaredHeightMm).toBeCloseTo(2700, 6);
    expect(space.declaredFinishCeilingHeightMm).toBeNull(); // not in the file: null, never a guess
    expect(space.geometryDims!.footprintAreaMm2).toBeCloseTo(12_000_000, -2);
    expect(space.geometryDims!.heightMm).toBeCloseTo(2700, 1);
  });

  it("links the window to its room through the space boundary, and everything to its storey", async () => {
    const { building: b } = await mm();
    expect(b.spaces[0].boundaryWindowIds).toEqual([b.windows[0].id]);
    const storeyId = b.storeys[0].id;
    for (const element of [b.spaces[0], b.doors[0], b.windows[0], b.walls[0], b.stairFlights[0]]) expect(element.storeyId).toBe(storeyId);
  });

  it("reports exactly what is missing", async () => {
    const { report } = await mm();
    const missing = (entity: string, field: string) => report.missing.find((m) => m.entity === entity && m.field === field)!;
    expect(missing("IfcWall", "Pset_WallCommon.IsExternal")).toMatchObject({ missing: 1, total: 1 });
    expect(missing("IfcSpace", "FinishCeilingHeight (quantity)")).toMatchObject({ missing: 1, total: 1 });
    expect(missing("IfcDoor", "OverallWidth")).toMatchObject({ missing: 0, total: 1 });
    expect(report.counts).toMatchObject({ IfcDoor: 1, IfcWindow: 1, IfcSpace: 1, IfcStairFlight: 1, IfcWall: 1, IfcBuildingStorey: 1 });
    expect(report.notes).toEqual([]); // nothing suspicious: declared riser (175) matches the geometry (1750 / 10)
  });
});

describe("the SAME building written in feet", () => {
  it("is extracted to the same millimetre values (this is the unit-conversion proof)", async () => {
    const a = (await mm()).building;
    const b = (await feet()).building;
    expect(b.units.lengthToMm).toBeCloseTo(304.8, 9);
    expect(b.units.areaToMm2).toBeCloseTo(92903.04, 6);

    const close = (x: number | null, y: number | null) => {
      expect(x).not.toBeNull();
      expect(x!).toBeCloseTo(y!, 3);
    };
    close(b.storeys[0].elevationMm, a.storeys[0].elevationMm);
    close(b.doors[0].declaredWidthMm, a.doors[0].declaredWidthMm);
    close(b.doors[0].declaredHeightMm, a.doors[0].declaredHeightMm);
    close(b.windows[0].declaredWidthMm, a.windows[0].declaredWidthMm);
    close(b.stairFlights[0].declaredRiserHeightMm, a.stairFlights[0].declaredRiserHeightMm);
    close(b.stairFlights[0].declaredTreadLengthMm, a.stairFlights[0].declaredTreadLengthMm);
    close(b.spaces[0].declaredHeightMm, a.spaces[0].declaredHeightMm);
    expect(b.spaces[0].declaredNetFloorAreaMm2!).toBeCloseTo(a.spaces[0].declaredNetFloorAreaMm2!, -1); // square feet -> mm^2
    // geometry must agree too (web-ifc scales it itself)
    close(b.doors[0].geometryDims!.widthMm, a.doors[0].geometryDims!.widthMm);
    expect(b.spaces[0].geometryDims!.footprintAreaMm2!).toBeCloseTo(a.spaces[0].geometryDims!.footprintAreaMm2!, -2);
    expect(b.stairFlights[0].riserCount).toBe(10);
  });
});

describe("real sample: sports hall (IFC4, exporter writes quantities)", () => {
  const hall = () => load("sports-hall", () => sample("sports-hall-ifc4.ifc"));

  it("has the expected element counts", async () => {
    const { report } = await hall();
    expect(report.counts).toMatchObject({ IfcBuildingStorey: 3, IfcSpace: 48, IfcDoor: 21, IfcWindow: 69, IfcWall: 78 });
  });

  it("DECLARED room area equals the area MEASURED from geometry for all 48 rooms (two independent routes agree)", async () => {
    const { building } = await hall();
    for (const space of building.spaces) {
      expect(space.declaredNetFloorAreaMm2).not.toBeNull();
      const measured = space.geometryDims!.footprintAreaMm2!;
      expect(Math.abs(space.declaredNetFloorAreaMm2! - measured) / measured).toBeLessThan(1e-4);
      expect(Math.abs(space.declaredHeightMm! - space.geometryDims!.heightMm)).toBeLessThan(1);
    }
  });

  it("declared door and window widths equal the geometry widths", async () => {
    const { building } = await hall();
    for (const element of [...building.doors, ...building.windows]) {
      expect(element.geometryDims!.widthMm / element.declaredWidthMm!).toBeCloseTo(1, 2);
    }
  });
});

describe("real sample: duplex apartment (IFC2x3, metre-based Revit export)", () => {
  const duplex = () => load("duplex", () => sample("duplex-apartment-ifc2x3.ifc"));

  it("extracts the expected counts, with IfcWallStandardCase counted as walls", async () => {
    const { report } = await duplex();
    expect(report.counts).toEqual({ IfcBuildingStorey: 4, IfcSpace: 21, IfcDoor: 14, IfcWindow: 24, IfcStairFlight: 2, IfcWall: 57, IfcSlab: 21 });
  });

  it("reads slabs: 20 floors that carry their plan outline (same area as their footprint) and a roof that does not", async () => {
    const { building } = await duplex();
    const floors = building.slabs.filter((s) => s.predefinedType === "FLOOR");
    expect(floors).toHaveLength(20);
    expect(building.slabs.filter((s) => s.predefinedType === "ROOF").map((s) => s.planTrianglesMm)).toEqual([[]]);
    for (const slab of floors) {
      const t = slab.planTrianglesMm;
      let area = 0;
      for (let i = 0; i < t.length; i += 6) area += Math.abs((t[i + 2] - t[i]) * (t[i + 5] - t[i + 1]) - (t[i + 4] - t[i]) * (t[i + 3] - t[i + 1])) / 2;
      expect(area / slab.geometryDims!.footprintAreaMm2!).toBeCloseTo(1, 6); // two routes to the same number
      expect(slab.storeyId).not.toBeNull();
    }
  });

  it("knows the building, its extent (foundations to roof top) and that the file declares no plot values", async () => {
    const { building } = await duplex();
    expect(building.building).toMatchObject({ id: "36", ifcGlobalId: "1xS3BCk291UvhgP2a6eflK" });
    expect(building.buildingBounds!.min.z).toBeCloseTo(-1423, 0); // foundation walls on storey T/FDN
    expect(building.buildingBounds!.max.z).toBeCloseTo(6762, 0);
    expect(building.site).toEqual({ totalAreaMm2: null, floorAreaRatio: null, buildingHeightLimitMm: null });
  });

  it("door sizes are in millimetres, not metres or kilometres (unit sanity)", async () => {
    const { building } = await duplex();
    for (const door of building.doors) {
      expect(door.declaredWidthMm!).toBeGreaterThan(500);
      expect(door.declaredWidthMm!).toBeLessThan(2500);
      expect(door.declaredHeightMm!).toBeGreaterThan(1800);
      expect(door.declaredHeightMm!).toBeLessThan(3000);
    }
  });

  it("room area is missing from the file's standard quantities, so geometry is the only source (the fallback path is exercised)", async () => {
    const { building, report } = await duplex();
    expect(building.spaces.every((s) => s.declaredNetFloorAreaMm2 === null)).toBe(true);
    expect(report.missing.find((m) => m.entity === "IfcSpace" && m.field.startsWith("NetFloorArea"))).toMatchObject({ missing: 21, total: 21 });
    for (const space of building.spaces) {
      expect(space.geometryDims!.footprintAreaMm2!).toBeGreaterThan(1_000_000); // > 1 m^2
      expect(space.geometryDims!.footprintAreaMm2!).toBeLessThan(200_000_000); // < 200 m^2 (the largest "space" is the 135 m^2 roof volume R301)
    }
  });

  it("flags the exporter's wrong RiserHeight (636 mm declared vs about 190 mm from geometry)", async () => {
    const { building, report } = await duplex();
    expect(building.stairFlights.every((f) => f.declaredRiserHeightMm! > 600)).toBe(true);
    expect(building.stairFlights.every((f) => f.riserCount === 16)).toBe(true);
    expect(report.notes.join(" ")).toMatch(/RiserHeight that disagrees with their geometry/);
  });

  it("assigns every element to a storey", async () => {
    const { building } = await duplex();
    const storeyIds = new Set(building.storeys.map((s) => s.id));
    for (const e of [...building.doors, ...building.windows, ...building.spaces, ...building.walls, ...building.stairFlights]) {
      expect(e.storeyId !== null && storeyIds.has(e.storeyId)).toBe(true);
    }
  });

  it("separates space geometry from the drawable meshes, and ids line up with the building model", async () => {
    const { meshes, spaceMeshes, building } = await duplex();
    expect(spaceMeshes).toHaveLength(21);
    expect(meshes.some((m) => m.ifcType.toLowerCase() === "ifcspace")).toBe(false);
    const ids = new Set(building.spaces.map((s) => s.id));
    expect(spaceMeshes.every((m) => ids.has(m.elementId))).toBe(true);
  });
});

describe("real samples with little data: nothing is invented", () => {
  it("simple building (IFC4): spaces exist but have no quantities, no boundaries and no walls psets; all stay null", async () => {
    const { building, report } = await load("simple", () => sample("simple-building-architecture-ifc4.ifc"));
    expect(building.spaces.every((s) => s.declaredNetFloorAreaMm2 === null && s.boundaryWindowIds === null)).toBe(true);
    expect(building.walls.every((w) => w.isExternal === null)).toBe(true);
    expect(report.notes.join(" ")).toMatch(/no space boundaries/);
    expect(building.doors).toHaveLength(0);
    // slabs with no PredefinedType are not assumed to be floors, so they carry no outline
    expect(building.slabs.length).toBeGreaterThan(0);
    expect(building.slabs.every((s) => s.predefinedType === null && s.planTrianglesMm.length === 0)).toBe(true);
  });

  it("sports hall: a Pset_SiteCommon that holds only a reference label gives no plot values", async () => {
    const { building } = await load("sports-hall", () => sample("sports-hall-ifc4.ifc"));
    expect(building.site).toEqual({ totalAreaMm2: null, floorAreaRatio: null, buildingHeightLimitMm: null });
  });

  it("a file without any building elements gives an empty (but valid) model", async () => {
    const { building } = await load("box", () => fixture("box-mm.ifc"));
    expect(building.spaces.length + building.doors.length + building.windows.length + building.walls.length + building.stairFlights.length).toBe(0);
    expect(building.projectName).toBe("P");
  });
});
