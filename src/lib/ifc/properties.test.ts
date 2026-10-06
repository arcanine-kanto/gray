import { IFCPROPERTYSET, IFCPROPERTYSINGLEVALUE, IFCRELDEFINESBYPROPERTIES, IFCRELDEFINESBYTYPE, IFCSIUNIT } from "web-ifc";
import { describe, expect, it } from "vitest";
import { buildPropertyIndex, pickProperty, pickQuantity } from "./properties";
import { enumeration, mockReader, num, ref, refs, str } from "./mock-reader";
import type { ProjectUnits } from "./units";

const MM: ProjectUnits = { lengthToMm: 1, areaToMm2: 1e6, lengthAssumed: false, notes: [] };
const FEET: ProjectUnits = { lengthToMm: 304.8, areaToMm2: 92903.04, lengthAssumed: false, notes: [] };

const single = (name: string, value: unknown, unit: number | null = null) => ({
  type: IFCPROPERTYSINGLEVALUE,
  Name: str(name),
  NominalValue: value,
  Unit: unit === null ? null : ref(unit),
});
const pset = (name: string, ...items: number[]) => ({ type: IFCPROPERTYSET, Name: str(name), HasProperties: refs(...items) });
const qset = (name: string, ...items: number[]) => ({ type: 1, Name: str(name), Quantities: refs(...items) });
const defines = (element: number, definition: number) => ({ type: IFCRELDEFINESBYPROPERTIES, RelatedObjects: refs(element), RelatingPropertyDefinition: ref(definition) });

describe("property index", () => {
  it("reads a boolean property attached to an element", () => {
    const reader = mockReader({
      10: single("IsExternal", { type: 3, name: "IFCBOOLEAN", value: true }),
      11: pset("Pset_DoorCommon", 10),
      12: defines(1, 11),
    });
    const props = buildPropertyIndex(reader, MM).propsOf(1);
    expect(pickProperty(props, ["Pset_DoorCommon"], "IsExternal")).toBe(true);
  });

  it("converts length properties from the project unit to mm", () => {
    const reader = mockReader({
      10: single("Width", num(3, "IFCLENGTHMEASURE")),
      11: pset("Pset_Test", 10),
      12: defines(1, 11),
    });
    expect(pickProperty(buildPropertyIndex(reader, FEET).propsOf(1), ["Pset_Test"], "Width")).toBeCloseTo(914.4, 9);
    expect(pickProperty(buildPropertyIndex(reader, MM).propsOf(1), ["Pset_Test"], "Width")).toBe(3);
  });

  it("a property's own Unit beats the project unit", () => {
    const reader = mockReader({
      5: { type: IFCSIUNIT, UnitType: enumeration("LENGTHUNIT"), Prefix: null, Name: enumeration("METRE") }, // metres
      10: single("Width", num(2, "IFCLENGTHMEASURE"), 5),
      11: pset("Pset_Test", 10),
      12: defines(1, 11),
    });
    expect(pickProperty(buildPropertyIndex(reader, MM).propsOf(1), ["Pset_Test"], "Width")).toBe(2000); // project is mm, property says metres
  });

  it("does not convert non-length numbers (a fire rating of 60 stays 60)", () => {
    const reader = mockReader({ 10: single("Rating", num(60, "IFCINTEGER")), 11: pset("Pset_Test", 10), 12: defines(1, 11) });
    expect(pickProperty(buildPropertyIndex(reader, FEET).propsOf(1), ["Pset_Test"], "Rating")).toBe(60);
  });

  it("converts quantities: lengths to mm, areas to mm^2", () => {
    const reader = mockReader({
      10: { type: 1, Name: str("Height"), Unit: null, LengthValue: num(9, "IFCLENGTHMEASURE") },
      11: { type: 1, Name: str("NetFloorArea"), Unit: null, AreaValue: num(100, "IFCAREAMEASURE") },
      13: qset("Qto_SpaceBaseQuantities", 10, 11),
      14: defines(1, 13),
    });
    const props = buildPropertyIndex(reader, FEET).propsOf(1);
    expect(pickQuantity(props, ["Qto_SpaceBaseQuantities"], "Height")).toBeCloseTo(2743.2, 9);
    expect(pickQuantity(props, ["Qto_SpaceBaseQuantities"], "NetFloorArea")).toBeCloseTo(9290304, 3);
  });

  it("set names match case-insensitively, and a differently-named quantity set is used as a last resort", () => {
    const reader = mockReader({
      10: { type: 1, Name: str("NetFloorArea"), Unit: null, AreaValue: num(12) },
      13: qset("Base Quantities", 10),
      14: defines(1, 13),
    });
    const props = buildPropertyIndex(reader, MM).propsOf(1);
    expect(pickQuantity(props, ["qto_spacebasequantities"], "NetFloorArea")).toBe(12e6); // via "any set" fallback
    expect(pickQuantity(props, ["qto_spacebasequantities"], "NetFloorArea", false)).toBeNull(); // fallback disabled
  });

  it("type-level sets apply, and the element's own set overrides them", () => {
    const reader = mockReader({
      20: single("IsExternal", { type: 3, name: "IFCBOOLEAN", value: false }),
      21: pset("Pset_DoorCommon", 20),
      22: { type: 1, Name: str("Type A"), HasPropertySets: refs(21) },
      23: { type: IFCRELDEFINESBYTYPE, RelatedObjects: refs(1, 2), RelatingType: ref(22) },
      30: single("IsExternal", { type: 3, name: "IFCBOOLEAN", value: true }),
      31: pset("Pset_DoorCommon", 30),
      32: defines(2, 31),
    });
    const index = buildPropertyIndex(reader, MM);
    expect(pickProperty(index.propsOf(1), ["Pset_DoorCommon"], "IsExternal")).toBe(false); // from the type
    expect(pickProperty(index.propsOf(2), ["Pset_DoorCommon"], "IsExternal")).toBe(true); // own set wins
  });

  it("returns nothing (not a guess) for an element with no data, and ignores dangling references", () => {
    const reader = mockReader({ 12: defines(1, 999) }); // 999 does not exist
    const props = buildPropertyIndex(reader, MM).propsOf(1);
    expect(pickProperty(props, ["Pset_DoorCommon"], "IsExternal")).toBeNull();
    expect(pickQuantity(buildPropertyIndex(reader, MM).propsOf(77), [], "Height")).toBeNull();
  });
});
