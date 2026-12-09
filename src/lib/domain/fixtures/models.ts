/**
 * Ready-made mock buildings. Each function returns a FRESH object, so one test can never alter another's data.
 *
 * Both houses have the same plan. In `nonCompliantModel()` every defect is deliberate and listed in `NON_COMPLIANT_EXPECTATIONS`,
 * which the tests assert and which is the guaranteed failing case for demos. All values are in millimetres / mm^2.
 * The thresholds the expectations refer to are the PLACEHOLDERS in rules.config.json, not verified regulation values.
 */
import type { ProjectInfo } from "../project";
import type { BuildingModel } from "../types";
import { makeDoor, makeSlab, makeSpace, makeStairFlight, makeStorey, makeWall, makeWindow, type BoxSpec } from "./builders";

const GROUND = 1; // storey ids
const FIRST = 2;

const UNITS = { lengthToMm: 1, areaToMm2: 1_000_000, lengthAssumed: false } as const;

const room = (x: number, y: number, dx: number, dy: number, dz = 2700): BoxSpec => ({ x, y, z: 0, dx, dy, dz });
const doorBox = (x: number, y: number, dx: number): BoxSpec => ({ x, y, z: 0, dx, dy: 50, dz: 2100 });
const windowBox = (x: number, y: number, dx: number, dz: number): BoxSpec => ({ x, y, z: 900, dx, dy: 200, dz });

function emptyModel(fileName: string): BuildingModel {
  return {
    fileName,
    ifcSchema: "IFC4",
    projectName: "Mock house",
    units: { ...UNITS },
    storeys: [makeStorey(GROUND, { name: "Ground floor", elevationMm: 0 }), makeStorey(FIRST, { name: "First floor", elevationMm: 3000 })],
    spaces: [],
    doors: [],
    windows: [],
    stairFlights: [],
    walls: [makeWall(900, { name: "South wall", storeyId: String(GROUND), isExternal: true, box: { x: 0, y: -200, z: 0, dx: 11000, dy: 200, dz: 2700 } })],
    slabs: [],
    building: { id: "800", ifcGlobalId: "GID-800", name: "Mock house" },
    buildingBounds: null,
    site: { totalAreaMm2: null, floorAreaRatio: null, buildingHeightLimitMm: null },
  };
}

/** A house in which every rule passes. */
export function compliantModel(): BuildingModel {
  const model = emptyModel("compliant-mock-house.ifc");
  const s = String(GROUND);
  model.spaces = [
    makeSpace(10, { name: "Living room", storeyId: s, declaredNetFloorAreaMm2: 20_000_000, declaredHeightMm: 2700, box: room(0, 0, 5000, 4000), boundaryWindowIds: ["30"] }),
    makeSpace(11, { name: "Bedroom 1", storeyId: s, declaredNetFloorAreaMm2: 12_000_000, declaredHeightMm: 2700, box: room(5000, 0, 4000, 3000), boundaryWindowIds: ["31"] }),
    makeSpace(12, { name: "Kitchen", storeyId: s, declaredNetFloorAreaMm2: 6_000_000, declaredHeightMm: 2700, box: room(0, 4000, 3000, 2000) }),
  ];
  model.doors = [
    makeDoor(20, { name: "Main door", storeyId: s, declaredWidthMm: 1000, declaredHeightMm: 2100, isExternal: true, box: doorBox(2000, 0, 1000) }),
    makeDoor(21, { name: "Bedroom door", storeyId: s, declaredWidthMm: 900, declaredHeightMm: 2100, isExternal: false, box: doorBox(5200, 0, 900) }),
  ];
  model.windows = [
    makeWindow(30, { name: "Living window", storeyId: s, declaredWidthMm: 2400, declaredHeightMm: 1200, box: windowBox(1000, 4000, 2400, 1200) }),
    makeWindow(31, { name: "Bedroom window", storeyId: s, declaredWidthMm: 1800, declaredHeightMm: 1200, box: windowBox(6000, 3000, 1800, 1200) }),
  ];
  model.stairFlights = [
    makeStairFlight(40, { name: "Main stair", storeyId: s, riserCount: 16, declaredRiserHeightMm: 175, declaredTreadLengthMm: 250, box: { x: 9100, y: 0, z: 0, dx: 4000, dy: 1000, dz: 2800 } }),
  ];
  // Whole-building data for the plot rules: a 77 m2 ground slab, and fabric from z = 0 (the wall base) up to 3000 mm.
  model.slabs = [makeSlab(60, { name: "Ground slab", storeyId: s, box: { x: 0, y: 0, z: -150, dx: 11000, dy: 7000, dz: 150 } })];
  model.buildingBounds = { min: { x: 0, y: -200, z: -150 }, max: { x: 13100, y: 7000, z: 3000 } };
  return model;
}

/** Project details under which `compliantModel()` passes the plot rules too: FSI 77 / 200 = 0.385, coverage 38.5%, height 3 m. */
export const COMPLIANT_PROJECT: ProjectInfo = Object.freeze({ plotAreaMm2: 200_000_000, permissibleFsi: 1, heightLimitMm: null, declaredHeightMm: null });

/**
 * The deliberately failing house. `NON_COMPLIANT_EXPECTATIONS` lists what each rule must say about it.
 * Rooms, with the floor area each one has (window ratios, ceiling heights and the stair are listed in NON_COMPLIANT_EXPECTATIONS):
 *   Living room 20 m2 (ok) | Bedroom 1 10.5 m2 (ok) | Bedroom 2 7 m2 (FAILS, declared) | Bedroom 3 6.5 m2 (FAILS, geometry only)
 *   Kitchen 4 m2 and Bathroom 2.55 m2 (not habitable by name) | a room with no name (skipped) | Study exactly 9 m2 (boundary: passes)
 */
export function nonCompliantModel(): BuildingModel {
  const model = emptyModel("non-compliant-mock-house.ifc");
  const g = String(GROUND);
  model.spaces = [
    makeSpace(10, { name: "Living room", storeyId: g, declaredNetFloorAreaMm2: 20_000_000, declaredHeightMm: 2700, box: room(0, 0, 5000, 4000), boundaryWindowIds: ["30"] }),
    makeSpace(11, { name: "Bedroom 1", storeyId: g, declaredNetFloorAreaMm2: 10_500_000, declaredHeightMm: 2700, box: room(5000, 0, 3500, 3000), boundaryWindowIds: ["31"] }),
    makeSpace(12, { name: "Bedroom 2", storeyId: g, declaredNetFloorAreaMm2: 7_000_000, declaredHeightMm: 2300, box: room(8500, 0, 2500, 2800, 2300), boundaryWindowIds: ["32"] }),
    makeSpace(13, { name: "Bedroom 3", storeyId: g, box: room(0, 4000, 2600, 2500) }), // no declared area: geometry gives 6.5 m2
    makeSpace(14, { name: "Kitchen", storeyId: g, declaredNetFloorAreaMm2: 4_000_000, box: room(2600, 4000, 2000, 2000) }),
    makeSpace(15, { name: "Bathroom", storeyId: g, declaredNetFloorAreaMm2: 2_550_000, box: room(4600, 4000, 1500, 1700) }),
    makeSpace(16, { name: "", classificationText: "", storeyId: g, box: room(6100, 4000, 2000, 2000) }), // unnamed
    makeSpace(17, { name: "Study", storeyId: g, declaredNetFloorAreaMm2: 9_000_000, box: room(8100, 4000, 3000, 3000) }), // exactly at the placeholder minimum
  ];
  model.doors = [
    makeDoor(20, { name: "Main door", storeyId: g, declaredWidthMm: 1000, declaredHeightMm: 2100, isExternal: true, box: doorBox(2000, 0, 1000) }),
    makeDoor(21, { name: "Living room door", storeyId: g, declaredWidthMm: 900, declaredHeightMm: 2100, box: doorBox(4000, 1000, 900) }),
    makeDoor(22, { name: "Bedroom 2 door", storeyId: g, declaredWidthMm: 700, declaredHeightMm: 2100, box: doorBox(8700, 0, 700) }), // FAILS (declared)
    makeDoor(23, { name: "Bathroom door", storeyId: g, box: doorBox(4700, 4000, 650) }), // FAILS (geometry only: 650 mm)
    makeDoor(24, { name: "Store door", storeyId: g }), // no width, no geometry: skipped
    makeDoor(25, { name: "Study door", storeyId: g, declaredWidthMm: 800, declaredHeightMm: 2100, box: doorBox(8300, 4000, 800) }), // exactly at the placeholder minimum
  ];
  model.windows = [
    // Each window sits in the wall of its own room. 30-32 are linked to their rooms by IFC space boundaries; 33 is NOT linked (found by position).
    makeWindow(30, { name: "Living window", storeyId: g, declaredWidthMm: 1800, declaredHeightMm: 1200, box: windowBox(1000, -200, 1800, 1200) }),
    makeWindow(31, { name: "Bedroom 1 window", storeyId: g, declaredWidthMm: 1200, declaredHeightMm: 1200, box: windowBox(5600, -200, 1200, 1200) }),
    makeWindow(32, { name: "Bedroom 2 window", storeyId: g, declaredWidthMm: 600, declaredHeightMm: 600, box: windowBox(9000, -200, 600, 600) }), // 0.36 m2 in a 7 m2 room
    makeWindow(33, { name: "Study window", storeyId: g, declaredWidthMm: 1200, declaredHeightMm: 1200, box: windowBox(8700, 7000, 1200, 1200) }),
  ];
  model.stairFlights = [
    // 16 risers of 220 mm, treads of 200 mm: steep (for the stair rule in a later phase). Total rise 3520 mm.
    makeStairFlight(40, { name: "Main stair", storeyId: g, riserCount: 16, declaredRiserHeightMm: 220, declaredTreadLengthMm: 200, box: { x: 9100, y: 6000, z: 0, dx: 3200, dy: 1000, dz: 3520 } }),
  ];
  return model;
}

/** What each of the first two rules must report for `nonCompliantModel()`. Ids are element ids (String(expressId)). */
export const NON_COMPLIANT_EXPECTATIONS = {
  // Placeholder thresholds in rules.config.json: door 800 mm, room 9 m2, ceiling 2400 mm, riser max 190 mm, tread min 250 mm, window share 10%.
  doorClearWidth: {
    violations: ["22", "23"], // 700 mm (IFC) and 650 mm (geometry)
    passes: ["20", "21", "25"], // 25 sits exactly on the 800 mm minimum
    skipped: ["24"],
    geometryFallback: ["23"],
  },
  habitableRoomMinArea: {
    violations: ["12", "13"], // 7.0 m2 (IFC) and 6.5 m2 (geometry)
    passes: ["10", "11", "17"], // 17 sits exactly on the 9 m2 minimum
    skipped: ["16"], // no name
    notApplicable: ["14", "15"], // kitchen, bathroom
    geometryFallback: ["13"],
  },
  minCeilingHeight: {
    violations: ["12"], // Bedroom 2: declared Height 2300 mm
    passes: ["10", "11", "13", "14", "15", "16", "17"],
    geometryFallback: ["13", "14", "15", "16", "17"], // rooms with no declared height are measured from their 3D volume (2700 mm)
  },
  stairRiserTread: {
    violations: ["40", "40"], // riser 220 mm (> 190) and tread 200 mm (< 250), both from the IFC and consistent with the geometry
    passes: [],
  },
  windowFloorAreaRatio: {
    violations: ["12", "13"], // Bedroom 2: 0.36 / 7.0 = 5.1% (IFC links); Bedroom 3: no window anywhere near (by position)
    passes: ["10", "11", "17"], // 17 (Study) passes only through the position-based link
    skipped: ["16"], // no name
    notApplicable: ["14", "15"],
    geometryFallback: ["13", "17"],
  },
} as const;
