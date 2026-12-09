import { expect, it } from "vitest";
import { EMPTY_PROJECT } from "@/lib/domain/project";
import { sampleBytes } from "@/lib/ifc/__fixtures__/sample-files";
import { loadIfc } from "@/lib/ifc/load-ifc";
import { prefillFromSite } from "@/lib/project-fields";
import { SAMPLES } from "@/lib/samples";
import { defaultRuleDefinitions } from "./config";
import { runRules } from "./engine";

it("checks every rule on the all-rules house with no missing inputs", async () => {
  const sample = SAMPLES.find((candidate) => candidate.id === "all-rules-house")!;
  const bytes = sampleBytes(sample.file);
  expect(bytes.byteLength).toBe(sample.sizeBytes);
  const { building, meshes, spaceMeshes } = await loadIfc(bytes, sample.file);
  expect(building.ifcSchema).toBe("IFC4");
  expect(building.spaces).toHaveLength(9);
  expect(spaceMeshes).toHaveLength(9);
  expect(meshes.some((mesh) => mesh.ifcType === "IfcStairFlight")).toBe(true);
  const { project } = prefillFromSite({ ...EMPTY_PROJECT, ...sample.scenario?.project }, building.site);
  expect(project).toMatchObject({ plotAreaMm2: 170_000_000, permissibleFsi: 1, heightLimitMm: 6100, plinthClearanceMm: 250 });
  const rules = defaultRuleDefinitions().map((rule) => ({ ...rule, enabled: sample.scenario?.enableAllRules || rule.enabled }));
  const report = runRules(building, rules, "t", project);
  expect(report.summary).toMatchObject({ rulesRun: 13, rulesWithErrors: 0, skipped: 0 });

  const expected: Record<string, number[]> = {
    "door-clear-width": [750],
    "habitable-room-min-area": [7_800_000],
    "min-ceiling-height": [2050, 2250, 2250, 2350],
    "stair-riser-tread": [200, 240],
    "window-floor-area-ratio": [0.6375 / 7.8],
    "building-height-max": [6350],
    "fsi-max": [186.42 / 170],
    "ground-coverage-max": [96 / 170],
    "udcpr-kitchen-height": [2600],
    "udcpr-sanitary-height": [2050],
    "udcpr-sanitary-size": [950, 1_377_500],
    "udcpr-plinth": [250],
    "udcpr-stair-riser-count": [16],
  };
  for (const result of report.results) {
    expect(result.checkedElementIds.length, result.ruleId).toBeGreaterThan(0);
    const actual = result.violations.map((finding) => finding.measured).sort((a, b) => a - b);
    expect(actual, result.ruleId).toHaveLength(expected[result.ruleId].length);
    expected[result.ruleId].forEach((measurement, index) => {
      expect(actual[index], result.ruleId).toBeCloseTo(measurement, 3);
    });
  }
});
