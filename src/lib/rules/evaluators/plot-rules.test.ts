/** The three whole-building rules (height, FSI, ground coverage). They share a subject (the IfcBuilding) and read Project details. */
import { describe, expect, it } from "vitest";
import { makeSlab, makeStorey } from "@/lib/domain/fixtures/builders";
import { COMPLIANT_PROJECT, compliantModel } from "@/lib/domain/fixtures/models";
import { EMPTY_PROJECT, type ProjectInfo } from "@/lib/domain/project";
import type { BuildingModel } from "@/lib/domain/types";
import { RuleParamError } from "../params";
import { evaluateBuildingHeightMax } from "./building-height-max";
import { evaluateFsiMax } from "./fsi-max";
import { evaluateGroundCoverageMax } from "./ground-coverage-max";
import { FALLBACK_BUILDING_ID } from "./whole-building";

const project = (o: Partial<ProjectInfo>): ProjectInfo => ({ ...EMPTY_PROJECT, ...o });

/** compliantModel() is 3 m tall with a 77 m2 ground slab. This adds a 60 m2 first floor and a 77 m2 basement, and makes it 6 m tall. */
function twoStoreysAndBasement(): BuildingModel {
  const model = compliantModel();
  model.storeys = [...model.storeys, makeStorey(3, { name: "Basement", elevationMm: -3000 })];
  model.slabs = [
    ...model.slabs,
    makeSlab(61, { storeyId: "2", box: { x: 0, y: 0, z: 2850, dx: 10000, dy: 6000, dz: 150 } }),
    makeSlab(62, { storeyId: "3", predefinedType: "BASESLAB", box: { x: 0, y: 0, z: -3000, dx: 11000, dy: 7000, dz: 150 } }),
  ];
  model.buildingBounds = { ...model.buildingBounds!, max: { ...model.buildingBounds!.max, z: 6000 } };
  return model;
}

describe("building-height-max", () => {
  const PARAMS = { maxHeightMm: 15000, allowGeometryFallback: true };

  it("PASS: measures the model from the ground-floor wall base to the top, marked as an estimate", () => {
    const out = evaluateBuildingHeightMax(compliantModel(), PARAMS);
    expect(out.checkedElementIds).toEqual(["800"]); // the IfcBuilding
    expect(out.fallbackElementIds).toEqual(["800"]);
    expect(out.findings).toEqual([]);
  });

  it("FAIL: a building above the maximum is reported against the IfcBuilding", () => {
    const out = evaluateBuildingHeightMax(twoStoreysAndBasement(), { ...PARAMS, maxHeightMm: 5000 });
    expect(out.findings[0]).toMatchObject({ elementId: "800", ifcGlobalId: "GID-800", measured: 6000, required: 5000, unit: "mm", comparison: "max", valueSource: "geometry" });
    expect(out.findings[0].message).toMatch(/^The building is 6,000 mm tall, above the limit of 5,000 mm \(the rule's maximum\)\. Source: measured in the 3D model/);
  });

  it("a height entered under Project details beats the estimate, and is not marked as one", () => {
    const out = evaluateBuildingHeightMax(twoStoreysAndBasement(), { ...PARAMS, maxHeightMm: 5500 }, project({ declaredHeightMm: 5400 }));
    expect(out.findings).toEqual([]); // the model would say 6000 mm
    expect(out.fallbackElementIds).toEqual([]);

    const fail = evaluateBuildingHeightMax(compliantModel(), { ...PARAMS, maxHeightMm: 5500 }, project({ declaredHeightMm: 5600 }));
    expect(fail.findings[0]).toMatchObject({ measured: 5600, valueSource: "user" });
  });

  it("a stricter limit from Project details (e.g. an airport NOC) governs, and the message says which limit applied", () => {
    const out = evaluateBuildingHeightMax(twoStoreysAndBasement(), PARAMS, project({ heightLimitMm: 4500 }));
    expect(out.findings[0]).toMatchObject({ required: 4500 });
    expect(out.findings[0].message).toContain("(the height limit entered under Project details)");
    // a looser one does not relax the rule
    expect(evaluateBuildingHeightMax(twoStoreysAndBasement(), { ...PARAMS, maxHeightMm: 5000 }, project({ heightLimitMm: 20000 })).findings[0].required).toBe(5000);
  });

  it("boundary: exactly the limit passes, a millimetre more fails", () => {
    expect(evaluateBuildingHeightMax(compliantModel(), { ...PARAMS, maxHeightMm: 3000 }).findings).toHaveLength(0);
    expect(evaluateBuildingHeightMax(compliantModel(), { ...PARAMS, maxHeightMm: 2999 }).findings).toHaveLength(1);
  });

  it("SKIPPED with a reason when nothing was entered and the model cannot give a height, or the estimate is switched off", () => {
    const noBounds = { ...compliantModel(), buildingBounds: null };
    expect(evaluateBuildingHeightMax(noBounds, PARAMS).skipped[0]).toMatchObject({ elementId: "800", reason: expect.stringMatching(/does not show where ground level is/) });
    expect(evaluateBuildingHeightMax(compliantModel(), { ...PARAMS, allowGeometryFallback: false }).skipped[0].reason).toMatch(/switched off/);
    expect(evaluateBuildingHeightMax(compliantModel(), { ...PARAMS, allowGeometryFallback: false }, project({ declaredHeightMm: 3000 })).checkedElementIds).toEqual(["800"]);
  });

  it("a file without an IfcBuilding still gets a result to point at", () => {
    const out = evaluateBuildingHeightMax({ ...compliantModel(), building: null }, { ...PARAMS, maxHeightMm: 1000 });
    expect(out.findings[0]).toMatchObject({ elementId: FALLBACK_BUILDING_ID, elementName: "Building" });
  });

  it("rejects a bad parameter with a message naming it", () => {
    expect(() => evaluateBuildingHeightMax(compliantModel(), { ...PARAMS, maxHeightMm: -1 })).toThrow(RuleParamError);
    expect(() => evaluateBuildingHeightMax(compliantModel(), { maxHeightMm: 1000 })).toThrow(/allowGeometryFallback/);
  });
});

describe("fsi-max", () => {
  const PARAMS = { includeBasements: false };

  it("PASS: built-up area / plot area within the permissible FSI", () => {
    const out = evaluateFsiMax(compliantModel(), PARAMS, COMPLIANT_PROJECT); // 77 / 200 = 0.385
    expect(out.checkedElementIds).toEqual(["800"]);
    expect(out.fallbackElementIds).toEqual(["800"]); // the area is always measured from the model
    expect(out.findings).toEqual([]);
  });

  it("FAIL: reports the FSI as a plain factor, with the areas and how they were measured", () => {
    const out = evaluateFsiMax(twoStoreysAndBasement(), PARAMS, project({ plotAreaMm2: 100_000_000, permissibleFsi: 1.1 })); // (77 + 60) / 100
    expect(out.findings[0]).toMatchObject({ elementId: "800", measured: 1.37, required: 1.1, unit: "factor", comparison: "max", valueSource: "geometry" });
    expect(out.findings[0].message).toBe(
      "A built-up area of 137.00 m² on a plot of 100.00 m² gives an FSI of 1.37, above the permissible 1.10 entered under Project details. " +
        "Source: gross floor area measured from the floor slabs in the 3D model (it includes walls, balconies, shafts and stair wells, which the regulation may exclude, so it can overstate).",
    );
  });

  it("leaves basements out by default and says so; includes them when asked", () => {
    const entered = project({ plotAreaMm2: 100_000_000, permissibleFsi: 3 });
    const out = evaluateFsiMax(twoStoreysAndBasement(), PARAMS, entered);
    expect(out.notes).toEqual([{ elementId: "800", elementName: "Mock house", message: "Left out of FSI as basements: Basement (77.00 m²)." }]);
    const tight = project({ plotAreaMm2: 100_000_000, permissibleFsi: 2 });
    expect(evaluateFsiMax(twoStoreysAndBasement(), PARAMS, tight).findings).toHaveLength(0); // 1.37
    expect(evaluateFsiMax(twoStoreysAndBasement(), { includeBasements: true }, tight).findings[0].measured).toBeCloseTo(2.14, 6); // (77 + 60 + 77) / 100
  });

  it("SKIPPED, naming exactly what to enter, when Project details are missing", () => {
    expect(evaluateFsiMax(compliantModel(), PARAMS).skipped[0].reason).toBe("Enter the plot area and the permissible FSI under Project details to check FSI.");
    expect(evaluateFsiMax(compliantModel(), PARAMS, project({ plotAreaMm2: 1e8 })).skipped[0].reason).toBe("Enter the permissible FSI under Project details to check FSI.");
    const empty = { ...compliantModel(), slabs: [], spaces: [] };
    expect(evaluateFsiMax(empty, PARAMS, COMPLIANT_PROJECT).skipped[0].reason).toMatch(/neither typed floor slabs nor rooms/);
  });

  it("measured from rooms when the file has no typed floor slabs, and the message says it understates", () => {
    const out = evaluateFsiMax({ ...compliantModel(), slabs: [] }, PARAMS, project({ plotAreaMm2: 10_000_000, permissibleFsi: 1 })); // rooms: 20 + 12 + 6 m2
    expect(out.findings[0].measured).toBeCloseTo(3.8, 6);
    expect(out.findings[0].message).toContain("the sum of room areas");
  });
});

describe("ground-coverage-max", () => {
  const PARAMS = { maxCoverageRatio: 0.5 };

  it("PASS and FAIL on the ground storey's area over the plot area", () => {
    expect(evaluateGroundCoverageMax(compliantModel(), PARAMS, COMPLIANT_PROJECT).findings).toEqual([]); // 77 / 200
    const out = evaluateGroundCoverageMax(compliantModel(), PARAMS, project({ plotAreaMm2: 140_000_000 })); // 77 / 140 = 55%
    expect(out.findings[0]).toMatchObject({ elementId: "800", measured: 0.55, required: 0.5, unit: "ratio", comparison: "max", valueSource: "geometry" });
    expect(out.findings[0].message).toMatch(/^The ground storey "Ground floor" covers 77\.00 m² of a 140\.00 m² plot \(55\.0%\), above the maximum of 50\.0%\./);
  });

  it("the basement and upper floors do not count, only the ground storey", () => {
    expect(evaluateGroundCoverageMax(twoStoreysAndBasement(), PARAMS, project({ plotAreaMm2: 154_000_000 })).findings).toEqual([]); // exactly 50%
  });

  it("SKIPPED with a reason when the plot area is missing or the ground storey cannot be found", () => {
    expect(evaluateGroundCoverageMax(compliantModel(), PARAMS).skipped[0].reason).toBe("Enter the plot area under Project details to check ground coverage.");
    const noElevations = { ...compliantModel(), storeys: compliantModel().storeys.map((s) => ({ ...s, elevationMm: null })) };
    expect(evaluateGroundCoverageMax(noElevations, PARAMS, COMPLIANT_PROJECT).skipped[0].reason).toMatch(/cannot be measured/);
  });

  it("rejects a share above 100%", () => {
    expect(() => evaluateGroundCoverageMax(compliantModel(), { maxCoverageRatio: 1.5 }, COMPLIANT_PROJECT)).toThrow(RuleParamError);
  });
});
