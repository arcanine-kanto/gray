import { describe, expect, it } from "vitest";
import { makeSpace, makeStorey } from "@/lib/domain/fixtures/builders";
import { compliantModel } from "@/lib/domain/fixtures/models";
import type { BuildingModel } from "@/lib/domain/types";
import { RuleParamError } from "../params";
import type { RuleParams } from "../types";
import { evaluateMinCeilingHeight } from "./min-ceiling-height";

const PARAMS: RuleParams = { minHeightMm: 2400, excludeKeywords: ["roof", "shaft"], allowGeometryFallback: true, allowStoreyFallback: true };
const withSpaces = (spaces: ReturnType<typeof makeSpace>[], storeys = compliantModel().storeys): BuildingModel => ({ ...compliantModel(), spaces, storeys });
const volume = (dz: number) => ({ x: 0, y: 0, z: 0, dx: 4000, dy: 3000, dz });

describe("min-ceiling-height", () => {
  it("PASS: a room that is high enough is checked and not reported", () => {
    const out = evaluateMinCeilingHeight(withSpaces([makeSpace(1, { name: "Bedroom", declaredFinishCeilingHeightMm: 2700 })]), PARAMS);
    expect(out.checkedElementIds).toEqual(["1"]);
    expect(out.findings).toEqual([]);
    expect(out.fallbackElementIds).toEqual([]);
  });

  it("FAIL: a low room is reported with measured, required, unit and the source", () => {
    const out = evaluateMinCeilingHeight(withSpaces([makeSpace(2, { name: "Bedroom 2", ifcGlobalId: "G2", declaredFinishCeilingHeightMm: 2300 })]), PARAMS);
    expect(out.findings[0]).toMatchObject({ elementId: "2", ifcGlobalId: "G2", measured: 2300, required: 2400, unit: "mm", comparison: "min", valueSource: "ifc" });
    expect(out.findings[0].message).toBe('Room "Bedroom 2" has a height of 2,300 mm, below the required minimum of 2,400 mm. Source: IFC FinishCeilingHeight quantity.');
  });

  it("boundary: exactly the minimum passes, a millimetre less fails", () => {
    expect(evaluateMinCeilingHeight(withSpaces([makeSpace(1, { name: "A", declaredHeightMm: 2400 })]), PARAMS).findings).toHaveLength(0);
    expect(evaluateMinCeilingHeight(withSpaces([makeSpace(1, { name: "A", declaredHeightMm: 2399 })]), PARAMS).findings).toHaveLength(1);
  });

  it("prefers FinishCeilingHeight over the gross Height quantity", () => {
    const space = makeSpace(1, { name: "A", declaredFinishCeilingHeightMm: 2300, declaredHeightMm: 3000 });
    expect(evaluateMinCeilingHeight(withSpaces([space]), PARAMS).findings[0].measured).toBe(2300);
  });

  it("uses the gross Height quantity when there is no finish height, and says it is gross", () => {
    const out = evaluateMinCeilingHeight(withSpaces([makeSpace(1, { name: "A", declaredHeightMm: 2300 })]), PARAMS);
    expect(out.findings[0].message).toMatch(/IFC Height quantity \(gross room height/);
    expect(out.fallbackElementIds).toEqual([]); // declared in the IFC: not a geometry fallback
  });

  it("GEOMETRY FALLBACK: with no declared height, the 3D volume's height is used and flagged", () => {
    const out = evaluateMinCeilingHeight(withSpaces([makeSpace(1, { name: "A", box: volume(2200) })]), PARAMS);
    expect(out.findings[0]).toMatchObject({ measured: 2200, valueSource: "geometry" });
    expect(out.findings[0].message).toMatch(/height of the room's 3D volume/);
    expect(out.fallbackElementIds).toEqual(["1"]);
  });

  it("STOREY FALLBACK: with nothing else, the storey-to-storey height is used, and labelled gross", () => {
    const storeys = [makeStorey(1, { elevationMm: 0 }), makeStorey(2, { elevationMm: 2300 })];
    const out = evaluateMinCeilingHeight(withSpaces([makeSpace(1, { name: "A", storeyId: "1" })], storeys), PARAMS);
    expect(out.findings[0]).toMatchObject({ measured: 2300, valueSource: "geometry" });
    expect(out.findings[0].message).toMatch(/storey-to-storey height \(gross/);
    expect(out.fallbackElementIds).toEqual(["1"]);
  });

  it("the storey fallback picks the NEXT storey up, whatever the order of the list", () => {
    const storeys = [makeStorey(3, { elevationMm: 6000 }), makeStorey(1, { elevationMm: 0 }), makeStorey(2, { elevationMm: 3000 })];
    const out = evaluateMinCeilingHeight(withSpaces([makeSpace(1, { name: "A", storeyId: "1" })], storeys), { ...PARAMS, minHeightMm: 4000 });
    expect(out.findings[0].measured).toBe(3000);
  });

  it("SKIPPED: nothing gives a height (top storey, no volume, no declared value)", () => {
    const storeys = [makeStorey(1, { elevationMm: 0 })];
    const out = evaluateMinCeilingHeight(withSpaces([makeSpace(1, { name: "A", storeyId: "1" })], storeys), PARAMS);
    expect(out.checkedElementIds).toEqual([]);
    expect(out.skipped[0].reason).toMatch(/no room height/);
  });

  it("SKIPPED: a storey with an unknown elevation cannot provide a height", () => {
    const storeys = [makeStorey(1, { elevationMm: null }), makeStorey(2, { elevationMm: 3000 })];
    expect(evaluateMinCeilingHeight(withSpaces([makeSpace(1, { name: "A", storeyId: "1" })], storeys), PARAMS).skipped).toHaveLength(1);
  });

  it("switching the fallbacks off makes the rule skip rooms that only have estimates", () => {
    const space = makeSpace(1, { name: "A", box: volume(2200) });
    const off = { ...PARAMS, allowGeometryFallback: false, allowStoreyFallback: false };
    expect(evaluateMinCeilingHeight(withSpaces([space]), off).skipped).toHaveLength(1);
  });

  it("a declared height of 0 is treated as missing, not as a 0 mm room", () => {
    const out = evaluateMinCeilingHeight(withSpaces([makeSpace(1, { name: "A", declaredFinishCeilingHeightMm: 0, declaredHeightMm: 0, box: volume(2700) })]), PARAMS);
    expect(out.findings).toEqual([]);
    expect(out.fallbackElementIds).toEqual(["1"]);
  });

  it("NOT APPLICABLE: a room whose name contains an exclude keyword is not judged", () => {
    const out = evaluateMinCeilingHeight(withSpaces([makeSpace(1, { name: "R301 Roof", declaredHeightMm: 100 })]), PARAMS);
    expect(out.notApplicableElementIds).toEqual(["1"]);
    expect(out.findings).toEqual([]);
  });

  it("an unnamed room IS checked (a height does not depend on the room's use)", () => {
    const out = evaluateMinCeilingHeight(withSpaces([makeSpace(1, { name: "", classificationText: "", declaredHeightMm: 2000 })]), PARAMS);
    expect(out.findings).toHaveLength(1);
  });

  it("rejects bad parameters", () => {
    expect(() => evaluateMinCeilingHeight(withSpaces([]), { ...PARAMS, minHeightMm: -1 })).toThrow(RuleParamError);
    expect(() => evaluateMinCeilingHeight(withSpaces([]), { ...PARAMS, allowStoreyFallback: "no" })).toThrow(/allowStoreyFallback/);
  });
});
