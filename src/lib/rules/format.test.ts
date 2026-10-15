import { describe, expect, it } from "vitest";
import { describeClause, describeSource, formatValue, friendlyType, limitWords } from "./format";

describe("plain-language helpers", () => {
  it("names a limit as words", () => {
    expect(limitWords("min")).toBe("at least");
    expect(limitWords("max")).toBe("at most");
  });
  it.each([
    ["IfcDoor", "Door"],
    ["IfcStairFlight", "Stair flight"],
    ["IfcBuildingStorey", "Building storey"],
    ["Mystery", "Mystery"],
  ])("friendlyType(%s) = %s", (input, expected) => expect(friendlyType(input)).toBe(expected));
  it("says a TODO clause is a placeholder, and passes a real one through", () => {
    expect(describeClause("TODO: verify against UDCPR 2020 (Maharashtra)")).toEqual({ placeholder: true, text: "Not yet checked against the regulation (placeholder)." });
    expect(describeClause("UDCPR 2020, 13.2")).toEqual({ placeholder: false, text: "UDCPR 2020, 13.2" });
  });
  it("formats values as before", () => expect(formatValue(762, "mm")).toBe("762 mm"));
});

describe("formatValue / describeSource for the plot rules", () => {
  it("shows FSI as a plain factor, not a percentage", () => {
    expect(formatValue(1.37, "factor")).toBe("1.37");
    expect(formatValue(0.55, "ratio")).toBe("55.0%");
  });

  it("names all three value sources", () => {
    expect(["ifc", "geometry", "user"].map((s) => describeSource(s as "ifc").badge)).toEqual(["From file", "Estimated", "Entered"]);
  });
});
