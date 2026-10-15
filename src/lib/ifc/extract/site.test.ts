import { IFCBUILDING, IFCPROPERTYSET, IFCPROPERTYSINGLEVALUE, IFCRELDEFINESBYPROPERTIES, IFCSITE } from "web-ifc";
import { describe, expect, it } from "vitest";
import type { ElementMesh } from "@/lib/domain/types";
import { mockReader, num, ref, refs, str } from "../mock-reader";
import { buildPropertyIndex } from "../properties";
import type { ProjectUnits } from "../units";
import { extractBuildingInfo, extractSiteDeclared, storeyElementBounds } from "./site";

const METRES: ProjectUnits = { lengthToMm: 1000, areaToMm2: 1e6, lengthAssumed: false, notes: [] };
const single = (name: string, value: unknown) => ({ type: IFCPROPERTYSINGLEVALUE, Name: str(name), NominalValue: value, Unit: null });

describe("extractSiteDeclared", () => {
  it("reads plot area, FSI and height limit from Pset_SiteCommon, converted to mm^2 / mm", () => {
    const reader = mockReader({
      1: { type: IFCSITE, GlobalId: str("S") },
      10: single("TotalArea", num(500, "IFCAREAMEASURE")),
      11: single("FloorAreaRatio", num(1.1, "IFCRATIOMEASURE")),
      12: single("BuildingHeightLimit", num(24, "IFCPOSITIVELENGTHMEASURE")),
      20: { type: IFCPROPERTYSET, Name: str("Pset_SiteCommon"), HasProperties: refs(10, 11, 12) },
      21: { type: IFCRELDEFINESBYPROPERTIES, RelatedObjects: refs(1), RelatingPropertyDefinition: ref(20) },
    });
    expect(extractSiteDeclared(reader, buildPropertyIndex(reader, METRES))).toEqual({
      totalAreaMm2: 500_000_000,
      floorAreaRatio: 1.1,
      buildingHeightLimitMm: 24_000,
    });
  });

  it("treats zero as absent, and a file without a site as having no values", () => {
    const withZero = mockReader({
      1: { type: IFCSITE },
      10: single("TotalArea", num(0, "IFCAREAMEASURE")),
      20: { type: IFCPROPERTYSET, Name: str("Pset_SiteCommon"), HasProperties: refs(10) },
      21: { type: IFCRELDEFINESBYPROPERTIES, RelatedObjects: refs(1), RelatingPropertyDefinition: ref(20) },
    });
    const none = { totalAreaMm2: null, floorAreaRatio: null, buildingHeightLimitMm: null };
    expect(extractSiteDeclared(withZero, buildPropertyIndex(withZero, METRES))).toEqual(none);
    const empty = mockReader({});
    expect(extractSiteDeclared(empty, buildPropertyIndex(empty, METRES))).toEqual(none);
  });
});

describe("extractBuildingInfo", () => {
  it("returns the first IfcBuilding, or null when there is none", () => {
    expect(extractBuildingInfo(mockReader({ 7: { type: IFCBUILDING, GlobalId: str("B1"), Name: str("Tower A") } }))).toEqual({
      id: "7",
      ifcGlobalId: "B1",
      name: "Tower A",
    });
    expect(extractBuildingInfo(mockReader({}))).toBeNull();
  });
});

describe("storeyElementBounds", () => {
  const point = (expressId: number, ifcType: string, z: number): ElementMesh => ({
    elementId: String(expressId),
    expressId,
    ifcType,
    positions: new Float32Array([0, 0, z, 1000, 1000, z]),
    indices: new Uint32Array(),
    color: [1, 1, 1, 1],
  });

  it("covers elements on a storey and ignores rooms, openings and off-storey objects such as terrain", () => {
    const onStorey = new Set([1, 2, 3]);
    const meshes = [point(1, "IfcWall", 0), point(1, "IfcWall", 3000), point(2, "IfcSpace", 9000), point(3, "IfcOpeningElement", -500), point(4, "IfcGeographicElement", 50_000)];
    const bounds = storeyElementBounds(meshes, (id) => (onStorey.has(id) ? "100" : null));
    expect(bounds).toEqual({ min: { x: 0, y: 0, z: 0 }, max: { x: 1000, y: 1000, z: 3000 } });
  });

  it("is null when nothing qualifies", () => {
    expect(storeyElementBounds([point(4, "IfcSite", 0)], () => null)).toBeNull();
  });
});
