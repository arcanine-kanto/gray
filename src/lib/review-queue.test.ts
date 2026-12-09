import { describe, expect, it } from "vitest";
import { EMPTY_PROJECT } from "./domain/project";
import { makeSpace } from "./domain/fixtures/builders";
import { compliantModel } from "./domain/fixtures/models";
import { indexElements } from "./element-index";
import { reviewItems } from "./review-queue";
import { rulesNamed } from "./rules/test-helpers";
import { runRules } from "./rules/engine";

describe("room mapping and review actions", () => {
  const rules = rulesNamed("udcpr-kitchen-height", "udcpr-sanitary-height", "udcpr-sanitary-size", "udcpr-plinth");
  const model = {
    ...compliantModel(),
    spaces: [
      makeSpace(101, { name: "Bathroom 1", declaredFinishCeilingHeightMm: 2090, box: { x: 0, y: 0, z: 0, dx: 980, dy: 1490, dz: 2090 } }),
      makeSpace(102, { name: "B104", declaredFinishCeilingHeightMm: 2600 }),
    ],
  };
  const info = indexElements(model);

  it("surfaces pending room classifications and project inputs as actionable items", () => {
    const report = runRules(model, rules, "t");
    const queue = reviewItems(report, rules, info);
    expect(queue).toEqual(expect.arrayContaining([
      expect.objectContaining({ action: "missing", rule: "Bathroom and WC dimensions", elementId: "101", open: "rooms" }),
      expect.objectContaining({ action: "missing", rule: "Kitchen height", elementId: "102", open: "rooms" }),
      expect.objectContaining({ action: "missing", rule: "Building plinth height", open: "project" }),
      expect.objectContaining({ action: "verify", elementId: "101", evidence: expect.stringContaining("2,090 mm") }),
    ]));
  });

  it("reruns applicable rules after the reviewer assigns a room and enters surveyed data", () => {
    const project = { ...EMPTY_PROJECT, roomUses: { "101": "combined", "102": "other" } as const, plinthDatum: "ground" as const, plinthClearanceMm: 250 };
    const report = runRules(model, rules, "t", project);
    const queue = reviewItems(report, rules, info);
    expect(queue[0]).toMatchObject({ action: "fix", rule: "Building plinth height", evidence: expect.stringContaining("250 mm") });
    expect(queue.filter((item) => item.rule === "Bathroom and WC dimensions")).toMatchObject([
      { elementId: "101", action: "verify" }, { elementId: "101", action: "verify" },
    ]);
    expect(queue.some((item) => item.action === "missing")).toBe(false);
    expect(report.project.roomUses).toEqual(project.roomUses);
  });
});
