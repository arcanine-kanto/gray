import { describe, expect, it } from "vitest";
import { makeDoor, makeSpace, makeStairFlight, makeStorey, makeWall, makeWindow } from "@/lib/domain/fixtures/builders";
import type { BuildingModel } from "@/lib/domain/types";
import { sampleBytes } from "@/lib/ifc/__fixtures__/sample-files";
import { loadIfc } from "@/lib/ifc/load-ifc";
import { indexElements, looksGenerated, roomLabel } from "./element-index";

const model = (parts: Partial<BuildingModel>): BuildingModel => ({
  fileName: "t.ifc",
  ifcSchema: "IFC4",
  projectName: "p",
  units: { lengthToMm: 1, areaToMm2: 1_000_000, lengthAssumed: false },
  storeys: [makeStorey(1, { name: "Level 1" }), makeStorey(2, { name: "Level 2" })],
  spaces: [],
  doors: [],
  windows: [],
  stairFlights: [],
  walls: [],
  slabs: [],
  building: null,
  buildingBounds: null,
  site: { totalAreaMm2: null, floorAreaRatio: null, buildingHeightLimitMm: null },
  ...parts,
});

describe("looksGenerated", () => {
  it.each([
    ["M_Single-Flush:0762 x 2032mm:0762 x 2032mm:150257", true],
    ["Stair:Residential - 200mm Max Riser 250mm Tread:151086:1", true],
    ["IfcDoor #123", true],
    ["", true],
    ["Bedroom 2 door", false],
    ["Store door", false],
    ["Door 12", false],
  ])("%j -> %s", (name, expected) => expect(looksGenerated(name)).toBe(expected));
});

describe("roomLabel", () => {
  it("joins name and long name without repeating words", () => {
    expect(roomLabel(makeSpace(1, { name: "A101", classificationText: "A101 Foyer" }))).toBe("A101 Foyer");
    expect(roomLabel(makeSpace(2, { name: "Room", classificationText: "Room Room" }))).toBe("Room");
    expect(roomLabel(makeSpace(3, { name: "R7", classificationText: "" }))).toBe("R7");
  });
});

describe("element descriptions", () => {
  const rooms = [
    makeSpace(10, { name: "A101", classificationText: "A101 Foyer", storeyId: "1", box: { x: 0, y: 0, z: 0, dx: 3000, dy: 3000, dz: 2700 } }),
    makeSpace(11, { name: "A102", classificationText: "A102 Kitchen", storeyId: "1", box: { x: 3100, y: 0, z: 0, dx: 3000, dy: 3000, dz: 2700 } }),
    makeSpace(12, { name: "B101", classificationText: "B101 Bedroom", storeyId: "2", box: { x: 0, y: 0, z: 3000, dx: 3000, dy: 3000, dz: 2700 } }),
    makeSpace(13, { name: "A109", classificationText: "A109 Far", storeyId: "1", box: { x: 20000, y: 0, z: 0, dx: 3000, dy: 3000, dz: 2700 } }),
  ];

  it("describes an exporter-named door by type, size, storey and the rooms it is near (closest first, same storey only)", () => {
    const door = makeDoor(20, { name: "M_Single-Flush:0762 x 2032mm:0762 x 2032mm:150257", storeyId: "1", declaredWidthMm: 762, declaredHeightMm: 2032, box: { x: 2900, y: 1000, z: 0, dx: 200, dy: 900, dz: 2032 } });
    const info = indexElements(model({ spaces: rooms, doors: [door] })).get("20")!;
    expect(info.label).toBe("Door 762 × 2032 mm");
    expect(info.where).toBe("Level 1 · near A101 Foyer, A102 Kitchen"); // not the room upstairs, not the far one
    expect(info.name).toBe("M_Single-Flush:0762 x 2032mm:0762 x 2032mm:150257"); // the file's own name is kept for reference
  });

  it("keeps a name a person chose, and still says where it is", () => {
    const door = makeDoor(21, { name: "Store door", storeyId: "1", declaredWidthMm: 900, declaredHeightMm: 2100, box: { x: 2900, y: 1000, z: 0, dx: 200, dy: 900, dz: 2100 } });
    const info = indexElements(model({ spaces: rooms, doors: [door] })).get("21")!;
    expect(info.label).toBe("Store door");
    expect(info.where).toContain("near A101 Foyer");
  });

  it("falls back to the measured size when no size is declared, and to just the type when there is none", () => {
    const measured = makeDoor(22, { name: "X:Y:1", box: { x: 0, y: 0, z: 0, dx: 900, dy: 50, dz: 2100 } });
    const nothing = makeWindow(23, { name: "W:1:2" });
    const index = indexElements(model({ doors: [measured], windows: [nothing] }));
    expect(index.get("22")!.label).toBe("Door 900 × 2100 mm");
    expect(index.get("23")!.label).toBe("Window");
    expect(index.get("23")!.where).toBe("");
  });

  it("describes rooms by their label, stair flights by their risers and the room they stand in, and walls by type", () => {
    const flight = makeStairFlight(30, { name: "Stair:Res:1:1", storeyId: "1", riserCount: 16, box: { x: 500, y: 500, z: 0, dx: 1000, dy: 2000, dz: 2700 } });
    const index = indexElements(model({ spaces: rooms, stairFlights: [flight], walls: [makeWall(40, { name: "Basic Wall:Generic:99" })] }));
    expect(index.get("30")!.where).toBe("Level 1 · in A101 Foyer");
    expect(index.get("10")!.label).toBe("A101 Foyer");
    expect(index.get("10")!.where).toBe("Level 1");
    expect(index.get("30")!.label).toBe("Stair flight 16 risers");
    expect(index.get("40")!.label).toBe("Wall");
  });

  it("ignores a room on another storey even when it overlaps the door in space", () => {
    const sameSpot = makeSpace(70, { name: "B900", classificationText: "B900 Upstairs", storeyId: "2", box: { x: 0, y: 0, z: 0, dx: 3000, dy: 3000, dz: 2700 } });
    const ground = makeSpace(71, { name: "A900", classificationText: "A900 Ground", storeyId: "1", box: { x: 0, y: 0, z: 0, dx: 3000, dy: 3000, dz: 2700 } });
    const door = makeDoor(72, { name: "A:B:1", storeyId: "1", box: { x: 1000, y: 1000, z: 0, dx: 900, dy: 50, dz: 2100 } });
    expect(indexElements(model({ spaces: [sameSpot, ground], doors: [door] })).get("72")!.where).toBe("Level 1 · near A900 Ground");
  });

  it("lists the closest room first, not the first alphabetically", () => {
    const farther = makeSpace(80, { name: "A1", classificationText: "A1 Farther", storeyId: "1", box: { x: 0, y: 0, z: 0, dx: 1000, dy: 3000, dz: 2700 } }); // 250 mm from the door
    const closer = makeSpace(81, { name: "Z1", classificationText: "Z1 Closer", storeyId: "1", box: { x: 1250, y: 0, z: 0, dx: 3000, dy: 3000, dz: 2700 } }); // door is inside it
    const door = makeDoor(82, { name: "A:B:1", storeyId: "1", box: { x: 1250, y: 1000, z: 0, dx: 900, dy: 50, dz: 2100 } });
    expect(indexElements(model({ spaces: [farther, closer], doors: [door] })).get("82")!.where).toBe("Level 1 · near Z1 Closer, A1 Farther");
  });

  it("names at most three nearby rooms", () => {
    const many = [1, 2, 3, 4, 5].map((i) => makeSpace(50 + i, { name: `R${i}`, classificationText: `R${i} Room`, storeyId: "1", box: { x: 0, y: 0, z: 0, dx: 3000, dy: 3000, dz: 2700 } }));
    const door = makeDoor(60, { name: "A:B:1", storeyId: "1", box: { x: 1000, y: 1000, z: 0, dx: 900, dy: 50, dz: 2100 } });
    expect(indexElements(model({ spaces: many, doors: [door] })).get("60")!.where.split(",").length).toBe(3);
  });

  it("is computed once per model", () => {
    const m = model({ spaces: rooms });
    expect(indexElements(m)).toBe(indexElements(m));
  });
});

describe("real Duplex: four doors of one type are told apart", () => {
  it("each narrow door gets the same label but its own place", async () => {
    const { building } = await loadIfc(sampleBytes("duplex-apartment-ifc2x3.ifc"), "d.ifc");
    const index = indexElements(building);
    const narrow = building.doors.filter((d) => d.declaredWidthMm! < 800).map((d) => index.get(d.id)!);
    expect(narrow).toHaveLength(4);
    expect(new Set(narrow.map((i) => i.label))).toEqual(new Set(["Door 762 × 2032 mm"]));
    expect(new Set(narrow.map((i) => i.where)).size).toBe(4); // every door has a different location text
    expect(narrow.every((i) => i.where.startsWith("Level") && i.where.includes("near"))).toBe(true);
  }, 60000);

  it("the two stair flights are told apart by the room they stand in", async () => {
    const { building } = await loadIfc(sampleBytes("duplex-apartment-ifc2x3.ifc"), "d.ifc");
    const index = indexElements(building);
    const flights = building.stairFlights.map((f) => index.get(f.id)!);
    expect(flights).toHaveLength(2);
    expect(flights.every((f) => f.where.includes(" in "))).toBe(true);
    expect(new Set(flights.map((f) => f.where)).size).toBe(2);
  }, 60000);
});

describe("the whole building", () => {
  it("is in the index as 'Whole building', so plot-rule results have a readable label", () => {
    const index = indexElements(model({ building: { id: "36", ifcGlobalId: "G", name: "Duplex" } }));
    expect(index.get("36")).toMatchObject({ label: "Whole building", ifcType: "IfcBuilding", name: "Duplex", ifcGlobalId: "G", where: "" });
  });

  it("still has an entry when the file has no IfcBuilding", () => {
    expect(indexElements(model({})).get("building")).toMatchObject({ label: "Whole building" });
  });
});
