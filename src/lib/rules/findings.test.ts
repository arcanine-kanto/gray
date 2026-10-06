import { describe, expect, it } from "vitest";
import { nonCompliantModel } from "@/lib/domain/fixtures/models";
import { defaultRuleDefinitions } from "./config";
import { runRules } from "./engine";
import { indexReport } from "./findings";
import { DOOR_AND_ROOM, rulesNamed } from "./test-helpers";

const report = runRules(nonCompliantModel(), rulesNamed(...DOOR_AND_ROOM), "t"); // rules 1 and 2 only: the all-rules view is tested below
const index = indexReport(report);

describe("indexReport on the non-compliant fixture", () => {
  it("marks exactly the planted violations as failing", () => {
    const failing = [...index.evaluated.values()].filter((e) => e.status === "fail").map((e) => e.elementId).sort();
    expect(failing).toEqual(["12", "13", "22", "23"]);
  });

  it("marks checked elements without a violation as passing, including the ones sitting exactly on the limit", () => {
    const passing = [...index.evaluated.values()].filter((e) => e.status === "pass").map((e) => e.elementId).sort();
    expect(passing).toEqual(["10", "11", "17", "20", "21", "25"]);
    expect(index.evaluated.get("25")!.passedRules.map((r) => r.ruleId)).toEqual(["door-clear-width"]);
  });

  it("flags only the elements whose result came from geometry as estimated", () => {
    const estimated = [...index.evaluated.values()].filter((e) => e.estimated).map((e) => e.elementId).sort();
    expect(estimated).toEqual(["13", "23"]);
  });

  it("never lists an element as evaluated when it was skipped or not applicable", () => {
    expect(index.evaluated.has("24")).toBe(false); // store door: no data
    expect(index.evaluated.has("16")).toBe(false); // unnamed room
    expect(index.evaluated.has("14")).toBe(false); // kitchen
    expect(index.skipped.get("24")![0]).toMatchObject({ ruleId: "door-clear-width", elementName: "Store door" });
    expect(index.skipped.get("16")![0].reason).toMatch(/no name/);
    expect(index.notApplicable.get("14")![0].ruleId).toBe("habitable-room-min-area");
    expect(index.notApplicable.get("15")).toHaveLength(1);
  });

  it("keeps a violation's full details attached to its element", () => {
    const entry = index.evaluated.get("22")!;
    expect(entry.violations).toHaveLength(1);
    expect(entry.violations[0]).toMatchObject({ ruleId: "door-clear-width", measured: 700, required: 800, valueSource: "ifc" });
  });
});

describe("indexReport edge cases", () => {
  it("an element failing two rules has two violations and status fail", () => {
    const rules = defaultRuleDefinitions();
    const door = rules.find((r) => r.id === "door-clear-width")!;
    const strict = { ...door, id: "door-clear-width-strict", name: "Strict", params: { ...door.params, minWidthMm: 1000 } };
    const multi = indexReport(runRules(nonCompliantModel(), [door, strict], "t"));
    expect(multi.evaluated.get("22")!.violations.map((v) => v.ruleId)).toEqual(["door-clear-width", "door-clear-width-strict"]);
    // door 21 (900 mm) passes the first rule and fails the second: status is fail, and it still lists the rule it passed
    const mixed = multi.evaluated.get("21")!;
    expect(mixed.status).toBe("fail");
    expect(mixed.passedRules.map((r) => r.ruleId)).toEqual(["door-clear-width"]);
  });

  it("ignores a rule that errored", () => {
    const rules = defaultRuleDefinitions();
    rules[0].params.minWidthMm = "wide";
    const idx = indexReport(runRules(nonCompliantModel(), rules, "t"));
    expect(idx.evaluated.has("22")).toBe(false);
    expect(idx.evaluated.has("12")).toBe(true); // the room rule still ran
  });

  it("an empty report gives empty indexes", () => {
    const idx = indexReport(runRules(nonCompliantModel(), [], "t"));
    expect(idx.evaluated.size + idx.skipped.size + idx.notApplicable.size).toBe(0);
  });
});

describe("indexReport with all five rules", () => {
  const all = indexReport(runRules(nonCompliantModel(), defaultRuleDefinitions(), "t"));

  it("an element failing several rules lists each violation (room 12 fails area, ceiling height and window share)", () => {
    expect(all.evaluated.get("12")!.violations.map((v) => v.ruleId).sort()).toEqual(["habitable-room-min-area", "min-ceiling-height", "window-floor-area-ratio"]);
  });

  it("the stair flight has two violations (riser and tread) from one rule", () => {
    expect(all.evaluated.get("40")!.violations.map((v) => v.comparison).sort()).toEqual(["max", "min"]);
  });

  it("the failing elements are exactly the planted ones", () => {
    const failing = [...all.evaluated.values()].filter((e) => e.status === "fail").map((e) => e.elementId).sort();
    expect(failing).toEqual(["12", "13", "22", "23", "40"]);
  });

  it("carries rule notes by element (the unlinked Study window is found by position)", () => {
    expect(all.notes.get("17")![0].message).toMatch(/found by position/);
    expect(all.notes.get("13")![0].message).toMatch(/No windows were found/);
  });
});
