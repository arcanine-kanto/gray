import { describe, expect, it } from "vitest";
import { defaultRuleDefinitions } from "./config";
import { formatWordList, fromDisplay, parseNumberInput, parseWordList, toDisplay, withRuleEnabled, withRuleParam } from "./param-editing";
import type { ParamMeta } from "./types";

const mm: ParamMeta & { kind: "mm" } = { key: "k", label: "L", kind: "mm", min: 0, max: 5000 };
const area: ParamMeta & { kind: "mm2" } = { key: "k", label: "L", kind: "mm2", min: 0, max: 100_000_000 };
const ratio: ParamMeta & { kind: "ratio" } = { key: "k", label: "L", kind: "ratio", min: 0, max: 1 };

describe("display conversion", () => {
  it("shows square metres for areas and percent for ratios, and converts back", () => {
    expect(toDisplay("mm2", 9_000_000)).toBe(9);
    expect(toDisplay("ratio", 0.1)).toBe(10); // not 10.000000000000002
    expect(fromDisplay("mm2", 9)).toBe(9_000_000);
    expect(fromDisplay("ratio", 12.5)).toBe(0.125);
    expect(toDisplay("mm", 800)).toBe(800);
  });

  it("round-trips every value without drift", () => {
    for (const v of [0, 0.05, 0.1, 0.125, 0.333]) expect(fromDisplay("ratio", toDisplay("ratio", v))).toBe(v);
    for (const v of [9_000_000, 9_500_000, 12_345_678]) expect(fromDisplay("mm2", toDisplay("mm2", v))).toBe(v);
  });
});

describe("parseNumberInput", () => {
  it("accepts a valid number and returns the STORED value", () => {
    expect(parseNumberInput("900", mm)).toEqual({ ok: true, value: 900 });
    expect(parseNumberInput("9.5", area)).toEqual({ ok: true, value: 9_500_000 }); // m2 typed, mm2 stored
    expect(parseNumberInput("12.5", ratio)).toEqual({ ok: true, value: 0.125 }); // % typed, ratio stored
  });

  it("accepts a decimal comma and surrounding spaces", () => {
    expect(parseNumberInput(" 9,5 ", area)).toEqual({ ok: true, value: 9_500_000 });
  });

  it("rejects text, empty input and half-typed numbers with a clear message", () => {
    for (const bad of ["", "  ", "abc", "1e3", "12abc", "--5", "1.2.3", "."]) expect(parseNumberInput(bad, mm)).toEqual({ ok: false, error: "Enter a number." });
  });

  it("rejects out-of-range values and states the range in the unit the user sees", () => {
    expect(parseNumberInput("-1", mm)).toEqual({ ok: false, error: "Enter a value between 0 and 5000 mm." });
    expect(parseNumberInput("6000", mm)).toMatchObject({ ok: false });
    expect(parseNumberInput("150", ratio)).toEqual({ ok: false, error: "Enter a value between 0 and 100 %." });
    expect(parseNumberInput("101", area)).toEqual({ ok: false, error: "Enter a value between 0 and 100 m²." });
  });

  it("the limits themselves are allowed", () => {
    expect(parseNumberInput("0", mm)).toEqual({ ok: true, value: 0 });
    expect(parseNumberInput("5000", mm)).toEqual({ ok: true, value: 5000 });
    expect(parseNumberInput("100", ratio)).toEqual({ ok: true, value: 1 });
  });

  it("a parameter with no limits accepts any number, and with one limit names it", () => {
    expect(parseNumberInput("-5", { key: "k", label: "L", kind: "mm" })).toEqual({ ok: true, value: -5 });
    expect(parseNumberInput("-5", { key: "k", label: "L", kind: "mm", min: 0 })).toEqual({ ok: false, error: "Enter a value at least 0 mm." });
  });
});

describe("word lists", () => {
  it("splits on commas and newlines, lower-cases, trims, de-duplicates", () => {
    expect(parseWordList("Bedroom, living ,\nDINING,bedroom,,  ")).toEqual(["bedroom", "living", "dining"]);
    expect(parseWordList("")).toEqual([]);
  });
  it("formats back", () => {
    expect(formatWordList(["a", "b"])).toBe("a, b");
  });
});

describe("immutable rule updates", () => {
  it("switches a rule on or off without touching the original", () => {
    const rules = defaultRuleDefinitions();
    const next = withRuleEnabled(rules, "door-clear-width", true);
    expect(next.find((r) => r.id === "door-clear-width")!.enabled).toBe(true);
    expect(rules.find((r) => r.id === "door-clear-width")!.enabled).toBe(false);
    expect(next.filter((r) => r.id !== "door-clear-width")).toEqual(rules.filter((r) => r.id !== "door-clear-width"));
  });

  it("changes one parameter and keeps the others", () => {
    const rules = defaultRuleDefinitions();
    const next = withRuleParam(rules, "door-clear-width", "minWidthMm", 900);
    const door = next.find((r) => r.id === "door-clear-width")!;
    expect(door.params).toMatchObject({ minWidthMm: 900, clearWidthDeductionMm: 0, allowGeometryFallback: true });
    expect(rules.find((r) => r.id === "door-clear-width")!.params.minWidthMm).toBe(800);
  });

  it("an unknown rule id changes nothing", () => {
    const rules = defaultRuleDefinitions();
    expect(withRuleEnabled(rules, "nope", false)).toEqual(rules);
  });
});

describe("every shipped numeric parameter can be edited through its own limits", () => {
  it("its default value is accepted by its own validation (so the UI never starts in an error state)", () => {
    for (const rule of defaultRuleDefinitions()) {
      for (const meta of rule.paramMeta) {
        if (meta.kind === "boolean" || meta.kind === "text-list") continue;
        const stored = rule.params[meta.key] as number;
        const typed = String(toDisplay(meta.kind, stored));
        expect(parseNumberInput(typed, meta as ParamMeta & { kind: "mm" }), `${rule.id}.${meta.key}`).toEqual({ ok: true, value: stored });
      }
    }
  });
});
