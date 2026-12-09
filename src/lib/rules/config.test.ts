import { describe, expect, it } from "vitest";
import { defaultRuleDefinitions, parseRuleConfig, RuleConfigError } from "./config";
import { evaluatorIds } from "./registry";

/** One valid rule entry to start the invalid cases from. */
const validRule = () => ({
  id: "r1",
  name: "Rule",
  description: "d",
  category: "egress",
  standard: "UDCPR 2020",
  clauseRef: "TODO: verify against UDCPR 2020 (Maharashtra)",
  verified: false,
  severity: "error",
  enabled: true,
  params: { minWidthMm: 800, allowGeometryFallback: true },
  paramMeta: [{ key: "minWidthMm", label: "Min width", kind: "mm" }],
  evaluatorId: "door-clear-width",
});

describe("shipped rules.config.json", () => {
  const rules = defaultRuleDefinitions();

  it("loads the eight legacy rules and five UDCPR rules", () => {
    expect(rules.map((r) => r.id)).toEqual([
      "door-clear-width",
      "habitable-room-min-area",
      "min-ceiling-height",
      "stair-riser-tread",
      "window-floor-area-ratio",
      "building-height-max",
      "fsi-max",
      "ground-coverage-max",
      "udcpr-kitchen-height",
      "udcpr-sanitary-height",
      "udcpr-sanitary-size",
      "udcpr-plinth",
      "udcpr-stair-riser-count",
    ]);
  });

  it("every rule points at a registered evaluator", () => {
    for (const rule of rules) expect(evaluatorIds()).toContain(rule.evaluatorId);
  });

  it("only enables scoped UDCPR screening rules by default", () => {
    expect(rules.filter((rule) => rule.enabled).map((rule) => rule.id)).toEqual([
      "udcpr-kitchen-height", "udcpr-sanitary-height", "udcpr-sanitary-size", "udcpr-plinth",
    ]);
    for (const rule of rules) {
      if (rule.verified) {
        expect(rule.clauseRef).toMatch(/^UDCPR 2020 \(30 Jan 2025\), §9\./);
      } else {
        expect(rule.clauseRef).toMatch(/^TODO: verify against (UDCPR 2020 \(Maharashtra\)|NBC 2016)$/);
        expect(rule.enabled).toBe(false);
      }
    }
  });

  it("describes every parameter for the UI, and nothing that does not exist", () => {
    for (const rule of rules) {
      expect(rule.paramMeta.map((m) => m.key).sort()).toEqual(Object.keys(rule.params).sort());
    }
  });

  it("gives each caller its own copy, so editing thresholds never alters the defaults", () => {
    const a = defaultRuleDefinitions();
    a[0].params.minWidthMm = 1;
    a[1].params.habitableKeywords = [];
    const b = defaultRuleDefinitions();
    expect(b[0].params.minWidthMm).toBe(800);
    expect((b[1].params.habitableKeywords as string[]).length).toBeGreaterThan(0);
  });
});

describe("parseRuleConfig validates untrusted input", () => {
  it("accepts a valid rule", () => {
    expect(parseRuleConfig({ rules: [validRule()] })).toHaveLength(1);
  });

  it("rejects input that is not { rules: [...] }", () => {
    expect(() => parseRuleConfig(null)).toThrow(RuleConfigError);
    expect(() => parseRuleConfig([])).toThrow(/"rules" array/);
    expect(() => parseRuleConfig({ rules: "no" })).toThrow(/"rules" array/);
  });

  it("reports EVERY problem at once, naming the rule and field", () => {
    const bad = { ...validRule(), severity: "catastrophic", enabled: "yes", name: "" };
    try {
      parseRuleConfig({ rules: [bad] });
      throw new Error("should have thrown");
    } catch (error) {
      expect(error).toBeInstanceOf(RuleConfigError);
      const problems = (error as RuleConfigError).problems;
      expect(problems).toHaveLength(3);
      expect(problems.join("\n")).toMatch(/Rule "r1": "severity" must be one of error, warning, info/);
      expect(problems.join("\n")).toMatch(/"enabled" must be true or false/);
      expect(problems.join("\n")).toMatch(/"name" must be a non-empty string/);
    }
  });

  it("rejects duplicate ids", () => {
    expect(() => parseRuleConfig({ rules: [validRule(), validRule()] })).toThrow(/duplicate id/);
  });

  it("rejects a parameter of an unsupported type", () => {
    const bad = { ...validRule(), params: { minWidthMm: { nested: 1 } } };
    expect(() => parseRuleConfig({ rules: [bad] })).toThrow(/param "minWidthMm" must be/);
  });

  it("rejects non-finite numbers", () => {
    const bad = { ...validRule(), params: { minWidthMm: Number.NaN } };
    expect(() => parseRuleConfig({ rules: [bad] })).toThrow(/param "minWidthMm"/);
  });

  it("rejects parameter metadata that describes a parameter which does not exist", () => {
    const bad = { ...validRule(), paramMeta: [{ key: "ghost", label: "Ghost", kind: "mm" }] };
    expect(() => parseRuleConfig({ rules: [bad] })).toThrow(/"ghost", which is not in "params"/);
  });

  it("rejects an unknown category or standard", () => {
    expect(() => parseRuleConfig({ rules: [{ ...validRule(), category: "plumbing" }] })).toThrow(/"category" must be one of/);
    expect(() => parseRuleConfig({ rules: [{ ...validRule(), standard: "IS 456" }] })).toThrow(/"standard" must be one of/);
  });
});
