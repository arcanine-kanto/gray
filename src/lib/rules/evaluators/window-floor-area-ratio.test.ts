import { describe, expect, it } from "vitest";
import { makeSpace, makeStorey, makeWindow } from "@/lib/domain/fixtures/builders";
import { compliantModel } from "@/lib/domain/fixtures/models";
import type { BuildingModel } from "@/lib/domain/types";
import { RuleParamError } from "../params";
import type { RuleParams } from "../types";
import { evaluateWindowFloorAreaRatio } from "./window-floor-area-ratio";

const PARAMS: RuleParams = {
  minRatio: 0.1,
  proximityMm: 300,
  habitableKeywords: ["bedroom", "living"],
  excludeKeywords: ["bath", "kitchen"],
  allowGeometryFallback: true,
};
const model = (spaces: ReturnType<typeof makeSpace>[], windows: ReturnType<typeof makeWindow>[]): BuildingModel => ({ ...compliantModel(), spaces, windows, storeys: [makeStorey(1), makeStorey(2)] });
/** A 4 m x 3 m room (12 m2) from (0,0). */
const room = (id: number, o: Parameters<typeof makeSpace>[1] = {}) => makeSpace(id, { name: "Bedroom", declaredNetFloorAreaMm2: 12_000_000, storeyId: "1", box: { x: 0, y: 0, z: 0, dx: 4000, dy: 3000, dz: 2700 }, ...o });
/** A window with a declared size, standing in the south wall of that room. */
const window = (id: number, w: number, h: number, o: Parameters<typeof makeWindow>[1] = {}) =>
  makeWindow(id, { name: `W${id}`, storeyId: "1", declaredWidthMm: w, declaredHeightMm: h, box: { x: 1000, y: -200, z: 900, dx: w, dy: 200, dz: h }, ...o });

describe("window-floor-area-ratio", () => {
  it("PASS: enough glazing, linked by the IFC, everything declared: checked, not estimated", () => {
    const out = evaluateWindowFloorAreaRatio(model([room(1, { boundaryWindowIds: ["10"] })], [window(10, 1500, 1200)]), PARAMS); // 1.8 / 12 = 15%
    expect(out.checkedElementIds).toEqual(["1"]);
    expect(out.findings).toEqual([]);
    expect(out.fallbackElementIds).toEqual([]);
    expect(out.notes).toEqual([]);
  });

  it("FAIL: too little glazing is reported as a ratio with the numbers in the message", () => {
    const out = evaluateWindowFloorAreaRatio(model([room(1, { name: "Bedroom 2", classificationText: "Bedroom 2", boundaryWindowIds: ["10"] })], [window(10, 1000, 600)]), PARAMS); // 0.6 / 12 = 5%
    expect(out.findings).toHaveLength(1);
    expect(out.findings[0]).toMatchObject({ elementId: "1", unit: "ratio", comparison: "min", valueSource: "ifc", required: 0.1 });
    expect(out.findings[0].measured).toBeCloseTo(0.05, 9);
    expect(out.findings[0].message).toBe(
      'Room "Bedroom 2" (habitable: its name contains "bedroom") has window area of 0.60 m², which is 5.0% of its 12.00 m² floor area, below the required minimum of 10.0%. Floor area: IFC NetFloorArea. Windows: 1 window(s) linked by the IFC space boundaries.',
    );
  });

  it("boundary: exactly the minimum share passes", () => {
    const out = evaluateWindowFloorAreaRatio(model([room(1, { boundaryWindowIds: ["10"] })], [window(10, 1200, 1000)]), PARAMS); // 1.2 / 12 = 10%
    expect(out.findings).toEqual([]);
  });

  it("adds up several windows", () => {
    const windows = [window(10, 700, 1000), window(11, 700, 1000)]; // 1.4 m2 together = 11.7%
    expect(evaluateWindowFloorAreaRatio(model([room(1, { boundaryWindowIds: ["10", "11"] })], windows), PARAMS).findings).toEqual([]);
    expect(evaluateWindowFloorAreaRatio(model([room(1, { boundaryWindowIds: ["10"] })], windows), PARAMS).findings).toHaveLength(1); // 0.7 m2 = 5.8% alone
  });

  it("POSITION FALLBACK: with no IFC links, a window in the room's wall is found by position, flagged as estimated, and noted", () => {
    const out = evaluateWindowFloorAreaRatio(model([room(1)], [window(10, 1500, 1200)]), PARAMS);
    expect(out.findings).toEqual([]);
    expect(out.fallbackElementIds).toEqual(["1"]);
    expect(out.notes[0].message).toMatch(/found by position.*upper bound/);
  });

  it("position fallback: an empty IFC link list ([]) is treated like no links (windows are rarely linked in real exports)", () => {
    const out = evaluateWindowFloorAreaRatio(model([room(1, { boundaryWindowIds: [] })], [window(10, 1500, 1200)]), PARAMS);
    expect(out.checkedElementIds).toEqual(["1"]);
    expect(out.fallbackElementIds).toEqual(["1"]);
  });

  it("position fallback ignores windows that are too far away or on another storey", () => {
    const far = window(10, 1500, 1200, { box: { x: 20000, y: -200, z: 900, dx: 1500, dy: 200, dz: 1200 } });
    const upstairs = window(11, 1500, 1200, { storeyId: "2" });
    const out = evaluateWindowFloorAreaRatio(model([room(1)], [far, upstairs]), PARAMS);
    expect(out.findings).toHaveLength(1);
    expect(out.findings[0].measured).toBe(0);
    expect(out.findings[0].message).toMatch(/no windows found near the room/);
    expect(out.notes[0].message).toMatch(/No windows were found within 300 mm/);
  });

  it("position fallback ignores a window whose height range does not overlap the room (e.g. a clerestory above a low room)", () => {
    const above = window(10, 1500, 1200, { box: { x: 1000, y: -200, z: 3000, dx: 1500, dy: 200, dz: 1200 } }); // room is 0..2700 high
    const out = evaluateWindowFloorAreaRatio(model([room(1)], [above]), PARAMS);
    expect(out.findings).toHaveLength(1);
    expect(out.findings[0].measured).toBe(0);
  });

  it("the proximity distance is a parameter: a window 500 mm off is missed at 300 mm and found at 600 mm", () => {
    const offset = window(10, 1500, 1200, { box: { x: 1000, y: -700, z: 900, dx: 1500, dy: 200, dz: 1200 } }); // ends 500 mm from the room
    expect(evaluateWindowFloorAreaRatio(model([room(1)], [offset]), PARAMS).findings).toHaveLength(1);
    expect(evaluateWindowFloorAreaRatio(model([room(1)], [offset]), { ...PARAMS, proximityMm: 600 }).findings).toHaveLength(0);
  });

  it("GEOMETRY SIZES: a window with no declared size is measured from its mesh (width x height) and flagged", () => {
    const measured = makeWindow(10, { name: "W", storeyId: "1", box: { x: 1000, y: -200, z: 900, dx: 1500, dy: 200, dz: 1200 } }); // 1.8 m2 from the mesh
    const out = evaluateWindowFloorAreaRatio(model([room(1, { boundaryWindowIds: ["10"] })], [measured]), PARAMS);
    expect(out.findings).toEqual([]);
    expect(out.fallbackElementIds).toEqual(["1"]);
  });

  it("a window with no size at all is not counted, and a note says so", () => {
    const unsized = makeWindow(10, { name: "W", storeyId: "1" });
    const out = evaluateWindowFloorAreaRatio(model([room(1, { boundaryWindowIds: ["10"] })], [unsized]), PARAMS);
    expect(out.findings).toHaveLength(1);
    expect(out.notes[0].message).toMatch(/1 window\(s\).*no usable size/);
  });

  it("a link to a window that does not exist in the model is ignored", () => {
    const out = evaluateWindowFloorAreaRatio(model([room(1, { boundaryWindowIds: ["999"] })], [window(10, 1500, 1200)]), PARAMS);
    expect(out.fallbackElementIds).toEqual(["1"]); // fell back to position, which finds window 10
    expect(out.findings).toEqual([]);
  });

  it("FLOOR AREA from geometry when none is declared, flagged", () => {
    const out = evaluateWindowFloorAreaRatio(model([room(1, { declaredNetFloorAreaMm2: null, boundaryWindowIds: ["10"] })], [window(10, 1000, 600)]), PARAMS);
    expect(out.findings[0].message).toMatch(/Floor area: measured from the 3D volume/);
    expect(out.fallbackElementIds).toEqual(["1"]);
    expect(out.findings[0].valueSource).toBe("geometry");
  });

  it("SKIPPED: a room with no floor area at all", () => {
    const out = evaluateWindowFloorAreaRatio(model([makeSpace(1, { name: "Bedroom" })], []), PARAMS);
    expect(out.skipped[0].reason).toMatch(/no floor area/);
  });

  it("SKIPPED: unnamed room; NOT APPLICABLE: non-habitable and unrecognised rooms", () => {
    const out = evaluateWindowFloorAreaRatio(
      model([makeSpace(1, { name: "", classificationText: "" }), makeSpace(2, { name: "Bathroom" }), makeSpace(3, { name: "Atrium" })], []),
      PARAMS,
    );
    expect(out.skipped.map((s) => s.elementId)).toEqual(["1"]);
    expect(out.notApplicableElementIds).toEqual(["2", "3"]);
  });

  it("with the fallback off, a room with no IFC window links is skipped (not judged on a guess)", () => {
    const out = evaluateWindowFloorAreaRatio(model([room(1)], [window(10, 1500, 1200)]), { ...PARAMS, allowGeometryFallback: false });
    expect(out.checkedElementIds).toEqual([]);
    expect(out.skipped[0].reason).toMatch(/position-based fallback is switched off/);
  });

  it("with the fallback off, IFC-linked rooms with declared sizes are still checked", () => {
    const out = evaluateWindowFloorAreaRatio(model([room(1, { boundaryWindowIds: ["10"] })], [window(10, 1500, 1200)]), { ...PARAMS, allowGeometryFallback: false });
    expect(out.checkedElementIds).toEqual(["1"]);
  });

  it("every room is accounted for exactly once", () => {
    const spaces = [room(1, { boundaryWindowIds: ["10"] }), makeSpace(2, { name: "Bathroom" }), makeSpace(3, { name: "" }), makeSpace(4, { name: "Bedroom" })];
    const out = evaluateWindowFloorAreaRatio(model(spaces, [window(10, 1500, 1200)]), PARAMS);
    const all = [...out.checkedElementIds, ...out.notApplicableElementIds, ...out.skipped.map((s) => s.elementId)].sort();
    expect(all).toEqual(["1", "2", "3", "4"]);
  });

  it("rejects bad parameters", () => {
    expect(() => evaluateWindowFloorAreaRatio(model([], []), { ...PARAMS, minRatio: 1.5 })).toThrow(/at most 1/);
    expect(() => evaluateWindowFloorAreaRatio(model([], []), { ...PARAMS, proximityMm: -1 })).toThrow(RuleParamError);
  });
});
