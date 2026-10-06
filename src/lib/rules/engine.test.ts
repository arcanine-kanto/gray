import { describe, expect, it } from "vitest";
import { compliantModel, NON_COMPLIANT_EXPECTATIONS, nonCompliantModel } from "@/lib/domain/fixtures/models";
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
    expect(report.summary).toEqual({ rulesRun: 2, rulesWithErrors: 0, elementsChecked: 5 + 5, violations: 4, skipped: 2, notApplicable: 2 });
    expect(report.violations).toHaveLength(4);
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
    const report = runRules(compliantModel(), defaultRuleDefinitions(), NOW);
    expect(report.violations).toEqual([]);
    expect(report.summary).toMatchObject({ violations: 0, skipped: 0, rulesWithErrors: 0 });
    expect(report.summary.elementsChecked).toBe(2 + 2); // 2 doors + 2 habitable rooms (the kitchen is not applicable)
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
    expect(report.results.map((r) => r.ruleId)).toEqual(["habitable-room-min-area"]);
    expect(report.summary.rulesRun).toBe(1);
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
