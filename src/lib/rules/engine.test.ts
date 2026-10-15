import { describe, expect, it } from "vitest";
import { COMPLIANT_PROJECT, compliantModel, NON_COMPLIANT_EXPECTATIONS, nonCompliantModel } from "@/lib/domain/fixtures/models";
import type { BuildingModel } from "@/lib/domain/types";
import { defaultRuleDefinitions } from "./config";
import { runRules } from "./engine";
import type { RuleDefinition } from "./types";

const NOW = "2026-01-01T00:00:00.000Z";
const rule = (id: string) => defaultRuleDefinitions().find((r) => r.id === id)!;
const ids = (list: { elementId: string }[]) => list.map((v) => v.elementId).sort();

/** Freeze an object tree so any accidental mutation throws. */
function deepFreeze<T>(value: T): T {
  if (typeof value === "object" && value !== null && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const child of Object.values(value)) deepFreeze(child);
  }
  return value;
}

describe("runRules on the deliberately non-compliant fixture", () => {
  const report = runRules(nonCompliantModel(), defaultRuleDefinitions(), NOW);
  const door = report.results.find((r) => r.ruleId === "door-clear-width")!;
  const room = report.results.find((r) => r.ruleId === "habitable-room-min-area")!;

  it("finds exactly the planted door defects", () => {
    const expected = NON_COMPLIANT_EXPECTATIONS.doorClearWidth;
    expect(ids(door.violations)).toEqual([...expected.violations]);
    expect(door.skipped.map((s) => s.elementId)).toEqual([...expected.skipped]);
    expect(door.fallbackElementIds).toEqual([...expected.geometryFallback]);
    expect([...door.checkedElementIds].sort()).toEqual([...expected.violations, ...expected.passes].sort());
  });

  it("finds exactly the planted room defects", () => {
    const expected = NON_COMPLIANT_EXPECTATIONS.habitableRoomMinArea;
    expect(ids(room.violations)).toEqual([...expected.violations]);
    expect(room.skipped.map((s) => s.elementId)).toEqual([...expected.skipped]);
    expect([...room.notApplicableElementIds].sort()).toEqual([...expected.notApplicable]);
    expect(room.fallbackElementIds).toEqual([...expected.geometryFallback]);
    expect([...room.checkedElementIds].sort()).toEqual([...expected.violations, ...expected.passes].sort());
  });

  it("stamps every violation with its rule, clause reference and severity", () => {
    for (const v of report.violations) {
      const source = defaultRuleDefinitions().find((r) => r.id === v.ruleId)!;
      expect(v.ruleName).toBe(source.name);
      expect(v.clauseRef).toBe(source.clauseRef);
      expect(v.severity).toBe(source.severity);
      expect(v.message.length).toBeGreaterThan(20);
    }
  });

  it("summarises the run", () => {
    expect(report.modelFileName).toBe("non-compliant-mock-house.ifc");
    expect(report.generatedAt).toBe(NOW);
    // distinct elements checked: 5 doors + 8 rooms + 1 stair flight. 9 violations (door 2, room area 2, ceiling 1, stair 2, window share 2).
    // skipped: store door, unnamed room (area rule), unnamed room (window rule), and the building for each of the three plot rules
    // (no project details were given, and the mock has no building bounds). not applicable: kitchen + bathroom, for each of the two rules that classify rooms.
    expect(report.summary).toEqual({ rulesRun: 8, rulesWithErrors: 0, elementsChecked: 14, violations: 9, skipped: 6, notApplicable: 4 });
    expect(report.violations).toHaveLength(9);
  });

  it("accounts for every door and every room exactly once", () => {
    const model = nonCompliantModel();
    const accountedDoors = [...door.checkedElementIds, ...door.skipped.map((s) => s.elementId)].sort();
    expect(accountedDoors).toEqual(model.doors.map((d) => d.id).sort());
    const accountedRooms = [...room.checkedElementIds, ...room.notApplicableElementIds, ...room.skipped.map((s) => s.elementId)].sort();
    expect(accountedRooms).toEqual(model.spaces.map((s) => s.id).sort());
  });
});

describe("runRules on the compliant fixture", () => {
  it("reports no violations and skips nothing", () => {
    const report = runRules(compliantModel(), defaultRuleDefinitions(), NOW, COMPLIANT_PROJECT);
    expect(report.violations).toEqual([]);
    expect(report.summary).toMatchObject({ violations: 0, skipped: 0, rulesWithErrors: 0 });
    expect(report.summary.elementsChecked).toBe(7); // 2 doors + 3 rooms (living, bedroom, kitchen: all have a height) + 1 stair flight + the building
    expect(report.project).toBe(COMPLIANT_PROJECT); // kept with the report
  });

  it("without project details, the plot rules say what to enter instead of passing", () => {
    const report = runRules(compliantModel(), defaultRuleDefinitions(), NOW);
    const reasons = report.results.flatMap((r) => r.skipped.map((s) => `${r.ruleId}: ${s.reason}`));
    expect(reasons).toEqual([
      "fsi-max: Enter the plot area and the permissible FSI under Project details to check FSI.",
      "ground-coverage-max: Enter the plot area under Project details to check ground coverage.",
    ]); // the height needs no input: it is measured from the model
  });
});

describe("the three later rules on the non-compliant fixture", () => {
  const report = runRules(nonCompliantModel(), defaultRuleDefinitions(), NOW);
  const result = (id: string) => report.results.find((r) => r.ruleId === id)!;

  it("ceiling height: exactly the planted defect, with fallbacks marked", () => {
    const e = NON_COMPLIANT_EXPECTATIONS.minCeilingHeight;
    const r = result("min-ceiling-height");
    expect(ids(r.violations)).toEqual([...e.violations]);
    expect([...r.checkedElementIds].sort()).toEqual([...e.violations, ...e.passes].sort());
    expect([...r.fallbackElementIds].sort()).toEqual([...e.geometryFallback]);
  });

  it("stairs: riser too high AND tread too shallow, both reported for the one flight", () => {
    const r = result("stair-riser-tread");
    expect(ids(r.violations)).toEqual([...NON_COMPLIANT_EXPECTATIONS.stairRiserTread.violations]);
    expect(r.violations.find((v) => v.comparison === "max")).toMatchObject({ measured: 220, required: 190, valueSource: "ifc" });
    expect(r.violations.find((v) => v.comparison === "min")).toMatchObject({ measured: 200, required: 250, valueSource: "ifc" });
    expect(r.notes).toEqual([]); // declared values agree with the geometry: nothing to remark
  });

  it("window share: exactly the planted defects, including the room found only by position", () => {
    const e = NON_COMPLIANT_EXPECTATIONS.windowFloorAreaRatio;
    const r = result("window-floor-area-ratio");
    expect(ids(r.violations)).toEqual([...e.violations]);
    expect([...r.checkedElementIds].sort()).toEqual([...e.violations, ...e.passes].sort());
    expect(r.skipped.map((s) => s.elementId)).toEqual([...e.skipped]);
    expect([...r.notApplicableElementIds].sort()).toEqual([...e.notApplicable]);
    expect([...r.fallbackElementIds].sort()).toEqual([...e.geometryFallback]);
    const bedroom2 = r.violations.find((v) => v.elementId === "12")!;
    expect(bedroom2.measured).toBeCloseTo(0.36 / 7, 6);
    expect(bedroom2.required).toBe(0.1);
    expect(bedroom2.valueSource).toBe("ifc"); // everything declared and linked by the IFC
    expect(r.violations.find((v) => v.elementId === "13")!.valueSource).toBe("geometry");
  });
});

describe("rules are data: editing a threshold changes the result with no code change", () => {
  it("a lower minimum width makes the narrow doors pass", () => {
    const rules = defaultRuleDefinitions();
    rules.find((r) => r.id === "door-clear-width")!.params.minWidthMm = 600;
    const report = runRules(nonCompliantModel(), rules, NOW);
    expect(report.results.find((r) => r.ruleId === "door-clear-width")!.violations).toEqual([]); // 700 and 650 are both >= 600
  });

  it("a higher minimum area makes the room that sat exactly on the old limit fail, while a bigger room still passes", () => {
    const rules = defaultRuleDefinitions();
    rules.find((r) => r.id === "habitable-room-min-area")!.params.minAreaMm2 = 10_000_000;
    const violations = runRules(nonCompliantModel(), rules, NOW).results.find((r) => r.ruleId === "habitable-room-min-area")!.violations;
    // Study (exactly 9.0 m2) now fails too; Bedroom 1 (10.5 m2) still passes the new 10 m2 limit.
    expect(ids(violations)).toEqual(["12", "13", "17"]);
  });
});

describe("enabling, ordering and severity", () => {
  it("runs only enabled rules, in the given order", () => {
    const rules = defaultRuleDefinitions().reverse();
    rules.find((r) => r.id === "door-clear-width")!.enabled = false;
    const report = runRules(nonCompliantModel(), rules, NOW);
    expect(report.results.map((r) => r.ruleId)).toEqual([
      "ground-coverage-max",
      "fsi-max",
      "building-height-max",
      "window-floor-area-ratio",
      "stair-riser-tread",
      "min-ceiling-height",
      "habitable-room-min-area",
    ]);
    expect(report.summary.rulesRun).toBe(7);
  });

  it("with every rule off, the report is empty but valid", () => {
    const rules = defaultRuleDefinitions().map((r) => ({ ...r, enabled: false }));
    const report = runRules(nonCompliantModel(), rules, NOW);
    expect(report.results).toEqual([]);
    expect(report.summary).toEqual({ rulesRun: 0, rulesWithErrors: 0, elementsChecked: 0, violations: 0, skipped: 0, notApplicable: 0 });
  });

  it("takes the severity of the violation from the rule definition", () => {
    const rules = defaultRuleDefinitions();
    rules.find((r) => r.id === "door-clear-width")!.severity = "warning";
    const report = runRules(nonCompliantModel(), rules, NOW);
    expect(report.violations.filter((v) => v.ruleId === "door-clear-width").every((v) => v.severity === "warning")).toBe(true);
    expect(report.violations.filter((v) => v.ruleId === "habitable-room-min-area").every((v) => v.severity === "error")).toBe(true);
  });

  it("one definition can be reused with different thresholds by giving it a different id (the evaluator is shared)", () => {
    const narrow = rule("door-clear-width");
    const strict: RuleDefinition = { ...narrow, id: "door-clear-width-strict", name: "Door clear width (strict)", params: { ...narrow.params, minWidthMm: 1000 } };
    const report = runRules(nonCompliantModel(), [narrow, strict], NOW);
    expect(ids(report.results[0].violations)).toEqual(["22", "23"]);
    expect(ids(report.results[1].violations)).toEqual(["21", "22", "23", "25"]); // 900, 700, 650, 800 are all under 1000
  });
});

describe("a broken rule never stops the others", () => {
  it("reports an unknown evaluator on that rule, and the other rule still runs", () => {
    const rules = defaultRuleDefinitions();
    rules[0] = { ...rules[0], evaluatorId: "does-not-exist" };
    const report = runRules(nonCompliantModel(), rules, NOW);
    expect(report.results[0].error).toBe('Unknown evaluator "does-not-exist".');
    expect(report.results[0].violations).toEqual([]);
    expect(report.results[1].error).toBeNull();
    expect(report.results[1].violations.length).toBeGreaterThan(0);
    expect(report.summary.rulesWithErrors).toBe(1);
  });

  it("reports a bad parameter in plain words", () => {
    const rules = defaultRuleDefinitions();
    rules[0].params.minWidthMm = "wide";
    const report = runRules(nonCompliantModel(), rules, NOW);
    expect(report.results[0].error).toBe('Parameter "minWidthMm" must be a number.');
    expect(report.results[1].error).toBeNull();
  });

  it("catches an unexpected failure inside a rule (here: a malformed model)", () => {
    const broken = { ...nonCompliantModel(), doors: undefined } as unknown as BuildingModel;
    const report = runRules(broken, defaultRuleDefinitions(), NOW);
    expect(report.results[0].error).toMatch(/failed unexpectedly/);
    expect(report.results[1].error).toBeNull();
  });

  it("does not treat inherited object keys such as 'constructor' as evaluators", () => {
    const rules = [{ ...rule("door-clear-width"), evaluatorId: "constructor" }];
    expect(runRules(compliantModel(), rules, NOW).results[0].error).toBe('Unknown evaluator "constructor".');
  });
});

describe("purity", () => {
  it("does not modify its inputs and gives the same answer twice", () => {
    const model = deepFreeze(nonCompliantModel());
    const rules = deepFreeze(defaultRuleDefinitions());
    const first = runRules(model, rules, NOW);
    const second = runRules(model, rules, NOW);
    expect(second).toEqual(first);
  });

  it("an empty model is fine", () => {
    const empty: BuildingModel = { ...compliantModel(), spaces: [], doors: [], windows: [], stairFlights: [], walls: [], storeys: [] };
    const report = runRules(empty, defaultRuleDefinitions(), NOW);
    expect(report.violations).toEqual([]);
    expect(report.summary.elementsChecked).toBe(0);
  });
});
