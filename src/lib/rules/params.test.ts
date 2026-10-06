import { describe, expect, it } from "vitest";
import { booleanParam, numberParam, RuleParamError, wordListParam } from "./params";

describe("parameter readers", () => {
  it("reads valid values", () => {
    expect(numberParam({ a: 800 }, "a", { min: 0 })).toBe(800);
    expect(booleanParam({ b: false }, "b")).toBe(false);
    expect(wordListParam({ w: [" Bedroom ", "LIVING", ""] }, "w")).toEqual(["bedroom", "living"]);
  });

  it("names the parameter when it is missing or the wrong type", () => {
    expect(() => numberParam({}, "minWidthMm")).toThrow(/minWidthMm.*number/);
    expect(() => numberParam({ a: "800" }, "a")).toThrow(RuleParamError);
    expect(() => numberParam({ a: Number.NaN }, "a")).toThrow(RuleParamError);
    expect(() => booleanParam({ b: "yes" }, "b")).toThrow(/true or false/);
    expect(() => wordListParam({ w: "bedroom" }, "w")).toThrow(/list of words/);
    expect(() => wordListParam({ w: ["ok", 3 as unknown as string] }, "w")).toThrow(RuleParamError);
  });

  it("enforces ranges", () => {
    expect(() => numberParam({ a: -1 }, "a", { min: 0 })).toThrow(/at least 0/);
    expect(() => numberParam({ a: 2000 }, "a", { max: 1000 })).toThrow(/at most 1000/);
  });
});
