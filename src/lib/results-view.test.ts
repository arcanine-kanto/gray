import { legacyScreeningRules } from "@/lib/rules/test-helpers";
import { describe, expect, it } from "vitest";
import { COMPLIANT_PROJECT, compliantModel, nonCompliantModel } from "@/lib/domain/fixtures/models";
import { runRules, type Violation } from "@/lib/rules";
import { groupViolations, headlineSentence, resultsHeadline } from "./results-view";
import { orderForTable } from "./violation-pins";

const v = (ruleId: string, elementId: string): Violation =>
  ({ ruleId, ruleName: ruleId.toUpperCase(), elementId, elementName: elementId, ifcGlobalId: "", measured: 0, required: 0, unit: "mm", comparison: "min", valueSource: "ifc", message: "", clauseRef: "", severity: "error" }) as Violation;

describe("groupViolations", () => {
  it("makes one group per rule, whole-building groups marked and first", () => {
    const { all } = orderForTable([v("door", "1"), v("door", "2"), v("fsi", "B"), v("room", "3")], "B");
    const groups = groupViolations(all, "B");
    expect(groups.map((g) => [g.ruleId, g.wholeBuilding, g.violations.length])).toEqual([
      ["fsi", true, 1],
      ["door", false, 2],
      ["room", false, 1],
    ]);
  });
});

describe("resultsHeadline / headlineSentence", () => {
  it("counts elements and building failures separately, and says what to enter next", () => {
    const report = runRules(nonCompliantModel(), legacyScreeningRules(), "t");
    const h = resultsHeadline(report, "800");
    expect(h).toMatchObject({ violations: 9, failingElements: 5, failingBuildingRules: [] }); // doors 22, 23; rooms 12, 13; stair 40
    expect(h.needsProjectDetails.map((n) => n.ruleName)).toEqual(["Building height", "FSI (floor space index)", "Ground coverage"]);
    expect(h.couldNotCheck).toBe(3); // the element skips; the plot ones are listed as "needs project details" instead
    expect(headlineSentence(h)).toBe("9 violations in 5 elements.");
  });

  it("names the plot rules the building fails", () => {
    const tight = { ...COMPLIANT_PROJECT, permissibleFsi: 0.1 };
    const h = resultsHeadline(runRules(compliantModel(), legacyScreeningRules(), "t", tight), "800");
    expect(headlineSentence(h)).toBe("The building as a whole fails FSI (floor space index).");
    expect(h.needsProjectDetails).toEqual([]);
  });

  it("says plainly when there is nothing", () => {
    expect(headlineSentence(resultsHeadline(runRules(compliantModel(), legacyScreeningRules(), "t", COMPLIANT_PROJECT), "800"))).toBe(
      "No violations found by the rules that could run.",
    );
  });
});
