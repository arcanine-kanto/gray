import { IFCCONVERSIONBASEDUNIT, IFCMEASUREWITHUNIT, IFCSIUNIT, IFCUNITASSIGNMENT } from "web-ifc";
import { describe, expect, it } from "vitest";
import { enumeration, mockReader, num, ref, refs, str } from "./mock-reader";
import { readProjectUnits } from "./units";

const si = (unitType: string, name: string, prefix: string | null = null) => ({
  type: IFCSIUNIT,
  UnitType: enumeration(unitType),
  Prefix: prefix ? enumeration(prefix) : null,
  Name: enumeration(name),
});
const assignment = (...ids: number[]) => ({ type: IFCUNITASSIGNMENT, Units: refs(...ids) });

describe("readProjectUnits", () => {
  it("millimetres: 1 unit = 1 mm, area in square metres = 1e6 mm^2", () => {
    const units = readProjectUnits(mockReader({ 1: assignment(2, 3), 2: si("LENGTHUNIT", "METRE", "MILLI"), 3: si("AREAUNIT", "SQUARE_METRE") }));
    expect(units).toMatchObject({ lengthToMm: 1, areaToMm2: 1e6, lengthAssumed: false });
  });

  it("metres and centimetres", () => {
    const m = readProjectUnits(mockReader({ 1: assignment(2), 2: si("LENGTHUNIT", "METRE") }));
    expect(m.lengthToMm).toBe(1000);
    const cm = readProjectUnits(mockReader({ 1: assignment(2), 2: si("LENGTHUNIT", "METRE", "CENTI") }));
    expect(cm.lengthToMm).toBe(10);
  });

  it("feet (conversion-based): 1 ft = 304.8 mm, 1 sq ft = 92903.04 mm^2", () => {
    const reader = mockReader({
      1: assignment(2, 5),
      2: { type: IFCCONVERSIONBASEDUNIT, UnitType: enumeration("LENGTHUNIT"), Name: str("FOOT"), ConversionFactor: ref(3) },
      3: { type: IFCMEASUREWITHUNIT, ValueComponent: num(0.3048), UnitComponent: ref(4) },
      4: si("LENGTHUNIT", "METRE"),
      5: { type: IFCCONVERSIONBASEDUNIT, UnitType: enumeration("AREAUNIT"), Name: str("SQUARE FOOT"), ConversionFactor: ref(6) },
      6: { type: IFCMEASUREWITHUNIT, ValueComponent: num(0.09290304), UnitComponent: ref(7) },
      7: si("AREAUNIT", "SQUARE_METRE"),
    });
    const units = readProjectUnits(reader);
    expect(units.lengthToMm).toBeCloseTo(304.8, 9);
    expect(units.areaToMm2).toBeCloseTo(92903.04, 6);
  });

  it("no unit assignment: assumes metres (IFC default, same as the geometry engine) and says so", () => {
    const units = readProjectUnits(mockReader({}));
    expect(units.lengthToMm).toBe(1000);
    expect(units.lengthAssumed).toBe(true);
    expect(units.notes.join(" ")).toMatch(/no length unit/i);
  });

  it("area unit missing: uses the square of the length unit and notes it", () => {
    const units = readProjectUnits(mockReader({ 1: assignment(2), 2: si("LENGTHUNIT", "METRE", "MILLI") }));
    expect(units.areaToMm2).toBe(1);
    expect(units.notes.join(" ")).toMatch(/area unit/i);
  });

  it("a self-referencing conversion unit (broken file) does not loop forever", () => {
    const reader = mockReader({
      1: assignment(2),
      2: { type: IFCCONVERSIONBASEDUNIT, UnitType: enumeration("LENGTHUNIT"), Name: str("LOOP"), ConversionFactor: ref(3) },
      3: { type: IFCMEASUREWITHUNIT, ValueComponent: num(2), UnitComponent: ref(2) },
    });
    const units = readProjectUnits(reader);
    expect(units.lengthAssumed).toBe(true);
  });

  it("an unknown SI prefix is rejected rather than guessed", () => {
    const units = readProjectUnits(mockReader({ 1: assignment(2), 2: si("LENGTHUNIT", "METRE", "BANANA") }));
    expect(units.lengthAssumed).toBe(true);
  });
});
