import { describe, expect, it } from "vitest";
import { makeSpace, makeStairFlight } from "@/lib/domain/fixtures/builders";
import { compliantModel } from "@/lib/domain/fixtures/models";
import { EMPTY_PROJECT } from "@/lib/domain/project";
import { runRules } from "../engine";
import { rulesNamed } from "../test-helpers";

const plan = (dx: number, dy: number, dz = 2500) => ({ x: 0, y: 0, z: 0, dx, dy, dz });

describe("UDCPR room height", () => {
  it("uses each room type's limit and treats an adequate overall extent as inconclusive", () => {
    const spaces = [
      makeSpace(1, { name: "Kitchen A", declaredFinishCeilingHeightMm: 2750 }),
      makeSpace(2, { name: "Kitchen B", declaredFinishCeilingHeightMm: 2740 }),
      makeSpace(3, { name: "Kitchenette", declaredFinishCeilingHeightMm: 2500 }),
      makeSpace(4, { name: "Kitchen C", box: plan(2000, 2000, 2700) }),
      makeSpace(5, { name: "Kitchen D", box: plan(2000, 2000, 2800), declaredHeightMm: 2800 }),
      makeSpace(6, { name: "WC 1", declaredFinishCeilingHeightMm: 2090 }),
      makeSpace(7, { name: "Bathroom 1", declaredFinishCeilingHeightMm: 2100 }),
    ];
    const report = runRules({ ...compliantModel(), spaces }, rulesNamed("udcpr-kitchen-height", "udcpr-sanitary-height"), "t");
    const [kitchen, sanitary] = report.results;
    expect(kitchen.checkedElementIds).toEqual(["1", "2", "4"]);
    expect(kitchen.fallbackElementIds).toEqual(["4"]);
    expect(kitchen.skipped.map((item) => item.elementId)).toEqual(["5"]);
    expect(kitchen.violations).toMatchObject([
      { elementId: "2", required: 2750, valueSource: "ifc", severity: "warning" },
      { elementId: "4", required: 2750, valueSource: "geometry", severity: "warning" },
    ]);
    expect(sanitary.checkedElementIds).toEqual(["6", "7"]);
    expect(sanitary.violations).toMatchObject([{ elementId: "6", required: 2100 }]);
  });
});

describe("UDCPR sanitary-room dimensions", () => {
  it("checks both sides or width and area, with ambiguous labels and irregular footprints left for review", () => {
    const irregular = makeSpace(6, { name: "WC 2", box: plan(1000, 1200) });
    irregular.geometryDims!.footprintAreaMm2 = 900000;
    const spaces = [
      makeSpace(1, { name: "Independent Bath", box: plan(1150, 1000) }),
      makeSpace(2, { name: "WC 1", box: plan(900, 900) }),
      makeSpace(3, { name: "Bath + WC", box: plan(900, 1600), declaredNetFloorAreaMm2: 1_400_000 }),
      makeSpace(4, { name: "Bathroom 1", box: plan(900, 1000) }),
      makeSpace(5, { name: "Bath + WC", box: plan(1000, 1500) }),
      irregular,
    ];
    const [result] = runRules({ ...compliantModel(), spaces }, rulesNamed("udcpr-sanitary-size"), "t").results;
    expect(result.checkedElementIds).toEqual(["1", "2", "3", "5"]);
    expect(result.skipped.map((item) => item.elementId)).toEqual(["4", "6"]);
    expect(result.violations).toMatchObject([
      { elementId: "1", measured: 1150, required: 1200, unit: "mm", valueSource: "geometry" },
      { elementId: "3", measured: 900, required: 1000, unit: "mm", valueSource: "geometry" },
      { elementId: "3", measured: 1_400_000, required: 1_500_000, unit: "mm2", valueSource: "ifc" },
    ]);
  });
});

describe("UDCPR building plinth", () => {
  const model = compliantModel();
  const rules = rulesNamed("udcpr-plinth");

  it("requires both a known reference level and a measurement", () => {
    for (const project of [EMPTY_PROJECT, { ...EMPTY_PROJECT, plinthClearanceMm: 0 }, { ...EMPTY_PROJECT, plinthDatum: "ground" as const }]) {
      const [result] = runRules(model, rules, "t", project).results;
      expect(result.checkedElementIds).toEqual([]);
      expect(result.skipped).toMatchObject([{ needsProjectDetails: true }]);
    }
  });

  it("uses the chosen reference and accepts the exact limit", () => {
    const ground = { ...EMPTY_PROJECT, plinthDatum: "ground" as const, plinthClearanceMm: 300 };
    const flood = { ...ground, plinthDatum: "high-flood" as const };
    expect(runRules(model, rules, "t", ground).violations).toEqual([]);
    expect(runRules(model, rules, "t", flood).violations).toMatchObject([{ measured: 300, required: 450, valueSource: "user" }]);
    expect(runRules(model, rules, "t", { ...flood, plinthClearanceMm: 450 }).violations).toEqual([]);
    expect(runRules(model, rules, "t", { ...ground, plinthClearanceMm: -50 }).violations).toMatchObject([{ measured: -50, required: 300 }]);
  });
});

describe("UDCPR exit stair risers per flight", () => {
  it("uses the declared integer riser count and reports missing counts", () => {
    const stairFlights = [makeStairFlight(1, { riserCount: 15 }), makeStairFlight(2, { riserCount: 16 }), makeStairFlight(3), makeStairFlight(4, { riserCount: 15.5 })];
    const [result] = runRules({ ...compliantModel(), stairFlights }, rulesNamed("udcpr-stair-riser-count"), "t").results;
    expect(result.checkedElementIds).toEqual(["1", "2"]);
    expect(result.skipped.map((item) => item.elementId)).toEqual(["3", "4"]);
    expect(result.violations).toMatchObject([{ elementId: "2", required: 15, unit: "count", valueSource: "ifc" }]);
  });
});
