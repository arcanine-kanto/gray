import { describe, expect, it } from "vitest";
import { makeSpace } from "@/lib/domain/fixtures/builders";
import { compliantModel } from "@/lib/domain/fixtures/models";
import type { BuildingModel } from "@/lib/domain/types";
import { RuleParamError } from "../params";
import type { RuleParams } from "../types";
import { evaluateHabitableRoomMinArea } from "./habitable-room-min-area";

const PARAMS: RuleParams = {
  minAreaMm2: 9_000_000,
  habitableKeywords: ["bedroom", "living", "study"],
  excludeKeywords: ["bath", "toilet", "kitchen", "roof"],
  allowGeometryFallback: true,
};

const withSpaces = (...spaces: ReturnType<typeof makeSpace>[]): BuildingModel => ({ ...compliantModel(), spaces });
const floor = (dx: number, dy: number) => ({ x: 0, y: 0, z: 0, dx, dy, dz: 2700 });

describe("habitable-room-min-area", () => {
  it("PASS: a large bedroom is checked and not reported", () => {
    const out = evaluateHabitableRoomMinArea(withSpaces(makeSpace(1, { name: "Bedroom 1", declaredNetFloorAreaMm2: 12_000_000 })), PARAMS);
    expect(out.checkedElementIds).toEqual(["1"]);
    expect(out.findings).toEqual([]);
  });

  it("FAIL: a small bedroom is reported with area in m2, the matched keyword and the source", () => {
    const out = evaluateHabitableRoomMinArea(withSpaces(makeSpace(2, { name: "Bedroom 2", ifcGlobalId: "XYZ", declaredNetFloorAreaMm2: 7_000_000 })), PARAMS);
    expect(out.findings).toHaveLength(1);
    expect(out.findings[0]).toMatchObject({ elementId: "2", ifcGlobalId: "XYZ", elementName: "Bedroom 2", measured: 7_000_000, required: 9_000_000, unit: "mm2", comparison: "min", valueSource: "ifc" });
    expect(out.findings[0].message).toBe(
      'Room "Bedroom 2" (habitable: its name contains "bedroom") has a floor area of 7.00 m², below the required minimum of 9.00 m². Source: IFC NetFloorArea quantity.',
    );
  });

  it("boundary: exactly the minimum passes, a tenth of a square metre less fails", () => {
    expect(evaluateHabitableRoomMinArea(withSpaces(makeSpace(1, { name: "Study", declaredNetFloorAreaMm2: 9_000_000 })), PARAMS).findings).toHaveLength(0);
    expect(evaluateHabitableRoomMinArea(withSpaces(makeSpace(1, { name: "Study", declaredNetFloorAreaMm2: 8_900_000 })), PARAMS).findings).toHaveLength(1);
  });

  it("GEOMETRY FALLBACK: with no NetFloorArea the measured floor area is used and flagged as an estimate", () => {
    const out = evaluateHabitableRoomMinArea(withSpaces(makeSpace(3, { name: "Bedroom 3", box: floor(2600, 2500) })), PARAMS); // 6.5 m2
    expect(out.checkedElementIds).toEqual(["3"]);
    expect(out.fallbackElementIds).toEqual(["3"]);
    expect(out.findings[0]).toMatchObject({ measured: 6_500_000, valueSource: "geometry" });
    expect(out.findings[0].message).toMatch(/measured from the room's 3D volume, because the IFC file has no NetFloorArea/);
  });

  it("the declared area wins over geometry when both exist", () => {
    const out = evaluateHabitableRoomMinArea(withSpaces(makeSpace(4, { name: "Living room", declaredNetFloorAreaMm2: 20_000_000, box: floor(1000, 1000) })), PARAMS);
    expect(out.findings).toEqual([]);
    expect(out.fallbackElementIds).toEqual([]);
  });

  it("SKIPPED: a habitable room with neither area nor geometry is reported with a reason", () => {
    const out = evaluateHabitableRoomMinArea(withSpaces(makeSpace(5, { name: "Bedroom 4" })), PARAMS);
    expect(out.checkedElementIds).toEqual([]);
    expect(out.skipped).toEqual([{ elementId: "5", elementName: "Bedroom 4", reason: "The IFC file gives no NetFloorArea and the room's 3D volume has no flat floor to measure." }]);
  });

  it("a room whose volume has no flat bottom (footprint null) cannot use the fallback", () => {
    const space = makeSpace(5, { name: "Bedroom 4", geometryDims: { widthMm: 3000, depthMm: 3000, heightMm: 2700, footprintAreaMm2: null } });
    expect(evaluateHabitableRoomMinArea(withSpaces(space), PARAMS).skipped).toHaveLength(1);
  });

  it("with the geometry fallback switched off, a room that only has geometry is skipped", () => {
    const out = evaluateHabitableRoomMinArea(withSpaces(makeSpace(6, { name: "Bedroom 5", box: floor(4000, 4000) })), { ...PARAMS, allowGeometryFallback: false });
    expect(out.skipped[0].reason).toMatch(/geometry fallback is switched off/);
  });

  it("NOT APPLICABLE: rooms that are not habitable by name are neither checked nor reported, and are not 'skipped'", () => {
    const out = evaluateHabitableRoomMinArea(
      withSpaces(
        makeSpace(7, { name: "Kitchen", declaredNetFloorAreaMm2: 1_000_000 }),
        makeSpace(8, { name: "Bathroom", declaredNetFloorAreaMm2: 1_000_000 }),
        makeSpace(9, { name: "Atrium", declaredNetFloorAreaMm2: 1_000_000 }), // matches no list: we do not know it is habitable
      ),
      PARAMS,
    );
    expect(out.notApplicableElementIds).toEqual(["7", "8", "9"]);
    expect(out.checkedElementIds).toEqual([]);
    expect(out.findings).toEqual([]);
    expect(out.skipped).toEqual([]);
  });

  it("an exclude keyword wins over a habitable keyword (a 'Bedroom bathroom' is not a bedroom)", () => {
    const out = evaluateHabitableRoomMinArea(withSpaces(makeSpace(10, { name: "Bedroom bathroom", declaredNetFloorAreaMm2: 3_000_000 })), PARAMS);
    expect(out.notApplicableElementIds).toEqual(["10"]);
    expect(out.findings).toEqual([]);
  });

  it("matching ignores case and uses the whole label (Name + LongName + ObjectType)", () => {
    const out = evaluateHabitableRoomMinArea(withSpaces(makeSpace(11, { name: "A202", classificationText: "A202 BEDROOM 1", declaredNetFloorAreaMm2: 5_000_000 })), PARAMS);
    expect(out.findings).toHaveLength(1);
  });

  it("keywords from parameters are trimmed and lower-cased", () => {
    const params = { ...PARAMS, habitableKeywords: ["  Studio "], excludeKeywords: [] };
    const out = evaluateHabitableRoomMinArea(withSpaces(makeSpace(12, { name: "Artist STUDIO", declaredNetFloorAreaMm2: 5_000_000 })), params);
    expect(out.findings).toHaveLength(1);
  });

  it("SKIPPED: a room with no name cannot be classified", () => {
    const out = evaluateHabitableRoomMinArea(withSpaces(makeSpace(13, { name: "", classificationText: "   ", declaredNetFloorAreaMm2: 1_000_000 })), PARAMS);
    expect(out.skipped).toHaveLength(1);
    expect(out.skipped[0].reason).toMatch(/no name/);
    expect(out.notApplicableElementIds).toEqual([]);
  });

  it("a declared area of 0 is treated as missing, not as a 0 m2 room", () => {
    const out = evaluateHabitableRoomMinArea(withSpaces(makeSpace(14, { name: "Bedroom", declaredNetFloorAreaMm2: 0, box: floor(4000, 4000) })), PARAMS);
    expect(out.findings).toEqual([]);
    expect(out.fallbackElementIds).toEqual(["14"]);
  });

  it("every room is accounted for exactly once (checked + not applicable + skipped = all rooms)", () => {
    const model = withSpaces(
      makeSpace(1, { name: "Bedroom 1", declaredNetFloorAreaMm2: 12_000_000 }),
      makeSpace(2, { name: "Bedroom 2" }),
      makeSpace(3, { name: "Kitchen" }),
      makeSpace(4, { name: "" }),
    );
    const out = evaluateHabitableRoomMinArea(model, PARAMS);
    const accounted = [...out.checkedElementIds, ...out.notApplicableElementIds, ...out.skipped.map((s) => s.elementId)].sort();
    expect(accounted).toEqual(["1", "2", "3", "4"]);
  });

  it("rejects bad parameters with a message naming the parameter", () => {
    expect(() => evaluateHabitableRoomMinArea(withSpaces(), { ...PARAMS, minAreaMm2: "9" })).toThrow(RuleParamError);
    expect(() => evaluateHabitableRoomMinArea(withSpaces(), { ...PARAMS, habitableKeywords: "bedroom" })).toThrow(/habitableKeywords/);
  });
});
