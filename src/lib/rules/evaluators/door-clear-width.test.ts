import { describe, expect, it } from "vitest";
import { makeDoor } from "@/lib/domain/fixtures/builders";
import type { BuildingModel } from "@/lib/domain/types";
import { compliantModel } from "@/lib/domain/fixtures/models";
import { RuleParamError } from "../params";
import type { RuleParams } from "../types";
import { evaluateDoorClearWidth } from "./door-clear-width";

const PARAMS: RuleParams = { minWidthMm: 800, clearWidthDeductionMm: 0, allowGeometryFallback: true };

/** A model containing only the given doors. */
const withDoors = (...doors: ReturnType<typeof makeDoor>[]): BuildingModel => ({ ...compliantModel(), doors });
const box = (dx: number) => ({ x: 0, y: 0, z: 0, dx, dy: 50, dz: 2100 });

describe("door-clear-width", () => {
  it("PASS: a door wider than the minimum is checked and not reported", () => {
    const out = evaluateDoorClearWidth(withDoors(makeDoor(1, { declaredWidthMm: 900 })), PARAMS);
    expect(out.checkedElementIds).toEqual(["1"]);
    expect(out.findings).toEqual([]);
    expect(out.skipped).toEqual([]);
    expect(out.fallbackElementIds).toEqual([]);
  });

  it("FAIL: a narrow door is reported with measured, required, unit, source and an explanation", () => {
    const door = makeDoor(2, { name: "Bedroom 2 door", ifcGlobalId: "ABC123", declaredWidthMm: 700 });
    const out = evaluateDoorClearWidth(withDoors(door), PARAMS);
    expect(out.checkedElementIds).toEqual(["2"]);
    expect(out.findings).toHaveLength(1);
    expect(out.findings[0]).toMatchObject({
      elementId: "2",
      ifcGlobalId: "ABC123",
      elementName: "Bedroom 2 door",
      measured: 700,
      required: 800,
      unit: "mm",
      comparison: "min",
      valueSource: "ifc",
    });
    expect(out.findings[0].message).toBe('Door "Bedroom 2 door" has a clear width of 700 mm, below the required minimum of 800 mm. Source: IFC OverallWidth of 700 mm.');
  });

  it("boundary: exactly the minimum passes, one millimetre less fails", () => {
    expect(evaluateDoorClearWidth(withDoors(makeDoor(1, { declaredWidthMm: 800 })), PARAMS).findings).toHaveLength(0);
    expect(evaluateDoorClearWidth(withDoors(makeDoor(1, { declaredWidthMm: 799 })), PARAMS).findings).toHaveLength(1);
  });

  it("tolerates floating-point noise just under the minimum (799.9999999999 is 800)", () => {
    expect(evaluateDoorClearWidth(withDoors(makeDoor(1, { declaredWidthMm: 799.9999999999 })), PARAMS).findings).toHaveLength(0);
  });

  it("GEOMETRY FALLBACK: with no OverallWidth the measured width is used, flagged as an estimate", () => {
    const out = evaluateDoorClearWidth(withDoors(makeDoor(3, { name: "Bathroom door", box: box(650) })), PARAMS);
    expect(out.checkedElementIds).toEqual(["3"]);
    expect(out.fallbackElementIds).toEqual(["3"]);
    expect(out.findings[0]).toMatchObject({ measured: 650, valueSource: "geometry" });
    expect(out.findings[0].message).toMatch(/estimated from the 3D model because the IFC file has no OverallWidth/);
    expect(out.findings[0].message).toMatch(/true opening is likely narrower/);
  });

  it("a passing door measured from geometry is still checked and still marked as a fallback", () => {
    const out = evaluateDoorClearWidth(withDoors(makeDoor(3, { box: box(1000) })), PARAMS);
    expect(out.findings).toEqual([]);
    expect(out.checkedElementIds).toEqual(["3"]);
    expect(out.fallbackElementIds).toEqual(["3"]);
  });

  it("the declared width wins over geometry when both exist", () => {
    const out = evaluateDoorClearWidth(withDoors(makeDoor(4, { declaredWidthMm: 900, box: box(700) })), PARAMS);
    expect(out.findings).toEqual([]);
    expect(out.fallbackElementIds).toEqual([]);
  });

  it("a declared width of 0 is treated as missing data, not as a 0 mm door", () => {
    const out = evaluateDoorClearWidth(withDoors(makeDoor(5, { declaredWidthMm: 0, box: box(1000) })), PARAMS);
    expect(out.findings).toEqual([]);
    expect(out.fallbackElementIds).toEqual(["5"]);
  });

  it("SKIPPED: no width and no geometry is reported with a reason, never counted as pass or fail", () => {
    const out = evaluateDoorClearWidth(withDoors(makeDoor(6, { name: "Store door" })), PARAMS);
    expect(out.checkedElementIds).toEqual([]);
    expect(out.findings).toEqual([]);
    expect(out.skipped).toEqual([{ elementId: "6", elementName: "Store door", reason: "The IFC file gives no OverallWidth and the door has no 3D geometry to measure." }]);
  });

  it("with the geometry fallback switched off, a door that only has geometry is skipped", () => {
    const out = evaluateDoorClearWidth(withDoors(makeDoor(7, { box: box(1000) })), { ...PARAMS, allowGeometryFallback: false });
    expect(out.checkedElementIds).toEqual([]);
    expect(out.skipped[0].reason).toMatch(/geometry fallback is switched off/);
  });

  it("the frame allowance is subtracted before comparing, and said in the message", () => {
    const params = { ...PARAMS, clearWidthDeductionMm: 100 };
    expect(evaluateDoorClearWidth(withDoors(makeDoor(8, { declaredWidthMm: 900 })), params).findings).toHaveLength(0); // 900 - 100 = 800
    const out = evaluateDoorClearWidth(withDoors(makeDoor(8, { declaredWidthMm: 850 })), params); // 750
    expect(out.findings[0]).toMatchObject({ measured: 750, required: 800 });
    expect(out.findings[0].message).toMatch(/OverallWidth of 850 mm minus a 100 mm frame allowance/);
  });

  it("a model with no doors gives an empty outcome", () => {
    expect(evaluateDoorClearWidth(withDoors(), PARAMS)).toEqual({ checkedElementIds: [], fallbackElementIds: [], notApplicableElementIds: [], findings: [], skipped: [], notes: [] });
  });

  it("rejects bad parameters with a message naming the parameter", () => {
    expect(() => evaluateDoorClearWidth(withDoors(), { ...PARAMS, minWidthMm: -5 })).toThrow(RuleParamError);
    expect(() => evaluateDoorClearWidth(withDoors(), { clearWidthDeductionMm: 0, allowGeometryFallback: true })).toThrow(/minWidthMm/);
    expect(() => evaluateDoorClearWidth(withDoors(), { ...PARAMS, allowGeometryFallback: "yes" })).toThrow(/allowGeometryFallback/);
  });

  it("does not modify the model it is given", () => {
    const model = withDoors(makeDoor(1, { declaredWidthMm: 700 }));
    const before = JSON.stringify(model);
    evaluateDoorClearWidth(model, PARAMS);
    expect(JSON.stringify(model)).toBe(before);
  });
});
