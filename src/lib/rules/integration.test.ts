/**
 * End to end: real IFC file -> parser -> normalized model -> rule engine.
 * Expected values are computed straight from the parsed model with simple filters (an independent oracle), not through the rule code.
 */
import { describe, expect, it } from "vitest";
import { sampleBytes } from "@/lib/ifc/__fixtures__/sample-files";
import { loadIfc, type LoadedIfc } from "@/lib/ifc/load-ifc";
import { defaultRuleDefinitions } from "./config";
import { runRules } from "./engine";

const cache = new Map<string, Promise<LoadedIfc>>();
const load = (file: string) => {
  if (!cache.has(file)) cache.set(file, loadIfc(sampleBytes(file), file));
  return cache.get(file)!;
};
const resultOf = (report: ReturnType<typeof runRules>, ruleId: string) => report.results.find((r) => r.ruleId === ruleId)!;
const PLACEHOLDER_MIN_WIDTH = 800; // rules.config.json placeholder, asserted in config.test.ts

describe("duplex apartment (IFC2x3): room areas exist only as geometry", () => {
  it("runs both rules without error", async () => {
    const { building } = await load("duplex-apartment-ifc2x3.ifc");
    const report = runRules(building, defaultRuleDefinitions(), "t");
    expect(report.summary.rulesWithErrors).toBe(0);
    expect(report.summary.rulesRun).toBe(8);
  });

  it("flags exactly the doors whose declared OverallWidth is below the minimum (checked independently)", async () => {
    const { building } = await load("duplex-apartment-ifc2x3.ifc");
    const door = resultOf(runRules(building, defaultRuleDefinitions(), "t"), "door-clear-width");
    const expected = building.doors.filter((d) => d.declaredWidthMm! < PLACEHOLDER_MIN_WIDTH).map((d) => d.id).sort();
    expect(expected.length).toBeGreaterThan(0); // the file really has narrow doors (762 mm)
    expect(door.violations.map((v) => v.elementId).sort()).toEqual(expected);
    for (const v of door.violations) {
      expect(v.valueSource).toBe("ifc");
      expect(v.measured).toBe(building.doors.find((d) => d.id === v.elementId)!.declaredWidthMm);
    }
    expect(door.checkedElementIds).toHaveLength(building.doors.length); // every door had a declared width
    expect(door.skipped).toEqual([]);
  });

  it("checks only bedrooms and living rooms, and every one of them via the geometry fallback", async () => {
    const { building } = await load("duplex-apartment-ifc2x3.ifc");
    const room = resultOf(runRules(building, defaultRuleDefinitions(), "t"), "habitable-room-min-area");
    const byId = new Map(building.spaces.map((s) => [s.id, s.classificationText]));
    expect(room.checkedElementIds.length).toBe(6); // 2 living rooms + 2 x Bedroom 1 + 2 x Bedroom 2
    for (const id of room.checkedElementIds) expect(byId.get(id)).toMatch(/bedroom|living/i);
    for (const id of room.notApplicableElementIds) expect(byId.get(id)).not.toMatch(/bedroom|living|dining|study/i);
    expect(room.fallbackElementIds.sort()).toEqual([...room.checkedElementIds].sort()); // the file declares no NetFloorArea at all
    expect(room.skipped).toEqual([]);
  });

  it("the Roof volume is not mistaken for a room", async () => {
    const { building } = await load("duplex-apartment-ifc2x3.ifc");
    const room = resultOf(runRules(building, defaultRuleDefinitions(), "t"), "habitable-room-min-area");
    const roof = building.spaces.find((s) => /roof/i.test(s.classificationText))!;
    expect(room.notApplicableElementIds).toContain(roof.id);
    expect(room.checkedElementIds).not.toContain(roof.id);
  });

  it("accounts for every room exactly once", async () => {
    const { building } = await load("duplex-apartment-ifc2x3.ifc");
    const room = resultOf(runRules(building, defaultRuleDefinitions(), "t"), "habitable-room-min-area");
    const accounted = [...room.checkedElementIds, ...room.notApplicableElementIds, ...room.skipped.map((s) => s.elementId)].sort();
    expect(accounted).toEqual(building.spaces.map((s) => s.id).sort());
  });

  it("is fast: the rules take far less than a frame to run", async () => {
    const { building } = await load("duplex-apartment-ifc2x3.ifc");
    const start = performance.now();
    runRules(building, defaultRuleDefinitions(), "t");
    expect(performance.now() - start).toBeLessThan(100);
  });
});

describe("sports hall (IFC4): declared quantities, but Dutch room names", () => {
  it("room-area rule finds no habitable rooms by English keywords: all 48 are 'not applicable', none wrongly judged", async () => {
    const { building } = await load("sports-hall-ifc4.ifc");
    const room = resultOf(runRules(building, defaultRuleDefinitions(), "t"), "habitable-room-min-area");
    expect(room.checkedElementIds).toEqual([]);
    expect(room.notApplicableElementIds).toHaveLength(48);
    expect(room.error).toBeNull();
  });

  it("the keyword list is data: adding the Dutch words makes the rule apply (and use the DECLARED area)", async () => {
    const { building } = await load("sports-hall-ifc4.ifc");
    const rules = defaultRuleDefinitions();
    const params = rules.find((r) => r.id === "habitable-room-min-area")!.params;
    params.habitableKeywords = ["kleedkamer"]; // "changing room"
    params.excludeKeywords = [];
    const room = resultOf(runRules(building, rules, "t"), "habitable-room-min-area");
    expect(room.checkedElementIds.length).toBeGreaterThan(0);
    expect(room.fallbackElementIds).toEqual([]); // every room has a declared NetFloorArea
  });

  it("flags exactly the doors narrower than the minimum", async () => {
    const { building } = await load("sports-hall-ifc4.ifc");
    const door = resultOf(runRules(building, defaultRuleDefinitions(), "t"), "door-clear-width");
    const expected = building.doors.filter((d) => d.declaredWidthMm! < PLACEHOLDER_MIN_WIDTH).map((d) => d.id).sort();
    expect(door.violations.map((v) => v.elementId).sort()).toEqual(expected);
  });
});

describe("a file with no doors", () => {
  it("simple building: door rule has nothing to do; the one habitable room is measured from geometry", async () => {
    const { building } = await load("simple-building-architecture-ifc4.ifc");
    const report = runRules(building, defaultRuleDefinitions(), "t");
    expect(resultOf(report, "door-clear-width").checkedElementIds).toEqual([]);
    const room = resultOf(report, "habitable-room-min-area");
    expect(room.checkedElementIds).toHaveLength(1);
    expect(room.fallbackElementIds).toHaveLength(1);
    expect(room.notApplicableElementIds).toHaveLength(1); // "entry hall hallway"
  });
});

describe("duplex apartment: plot rules (the figures quoted in the README)", () => {
  it("6 violations with no Project details (height passes, FSI and coverage say what to enter); on a 250 m2 plot, FSI 1.20 and coverage 72%", async () => {
    const { building } = await load("duplex-apartment-ifc2x3.ifc");
    const bare = runRules(building, defaultRuleDefinitions(), "t");
    expect(bare.violations).toHaveLength(6);
    expect(resultOf(bare, "building-height-max").checkedElementIds).toEqual(["36"]);
    expect(resultOf(bare, "fsi-max").skipped[0].reason).toMatch(/^Enter the plot area and the permissible FSI/);

    const withPlot = runRules(building, defaultRuleDefinitions(), "t", { plotAreaMm2: 250_000_000, permissibleFsi: 1.1, heightLimitMm: null, declaredHeightMm: null });
    const fsi = resultOf(withPlot, "fsi-max").violations;
    expect(fsi).toHaveLength(1);
    expect(fsi[0].elementId).toBe("36");
    expect(fsi[0].measured).toBeCloseTo(1.2, 2); // (181 + 118) m2 / 250 m2
    expect(resultOf(withPlot, "ground-coverage-max").violations[0].measured).toBeCloseTo(0.72, 2); // 181 / 250
    expect(withPlot.violations).toHaveLength(8);
  });
});
