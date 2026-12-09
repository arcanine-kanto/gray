import { describe, expect, it } from "vitest";
import { EMPTY_PROJECT } from "@/lib/domain/project";
import { displayProjectField, parseProjectField, PLINTH_CLEARANCE_FIELD, prefillFromSite, PROJECT_FIELDS } from "./project-fields";

const field = (key: string) => PROJECT_FIELDS.find((f) => f.key === key)!;

describe("parseProjectField", () => {
  it("converts metres and square metres to the stored millimetres", () => {
    expect(parseProjectField("250", field("plotAreaMm2"))).toEqual({ ok: true, value: 250_000_000 });
    expect(parseProjectField("24.5", field("heightLimitMm"))).toEqual({ ok: true, value: 24_500 });
    expect(parseProjectField("1,1", field("permissibleFsi"))).toEqual({ ok: true, value: 1.1 }); // decimal comma
  });

  it("accepts a zero or negative plinth elevation relative to the survey datum", () => {
    expect(parseProjectField("0", PLINTH_CLEARANCE_FIELD)).toEqual({ ok: true, value: 0 });
    expect(parseProjectField("-0.05", PLINTH_CLEARANCE_FIELD)).toEqual({ ok: true, value: -50 });
  });

  it("treats an empty field as 'not entered', which is valid", () => {
    expect(parseProjectField("  ", field("plotAreaMm2"))).toEqual({ ok: true, value: null });
  });

  it("rejects text, negatives and out-of-range values with a message", () => {
    expect(parseProjectField("abc", field("plotAreaMm2"))).toEqual({ ok: false, error: "Enter a number, or leave it empty." });
    expect(parseProjectField("-5", field("plotAreaMm2")).ok).toBe(false);
    expect(parseProjectField("0", field("permissibleFsi"))).toEqual({ ok: false, error: "Enter a value between 0.01 and 20." });
  });
});

describe("displayProjectField", () => {
  it("shows stored values in display units without float noise, and empty for null", () => {
    expect(displayProjectField(250_000_000, field("plotAreaMm2"))).toBe("250");
    expect(displayProjectField(24_500, field("heightLimitMm"))).toBe("24.5");
    expect(displayProjectField(null, field("heightLimitMm"))).toBe("");
  });
});

describe("prefillFromSite", () => {
  const site = { totalAreaMm2: 500_000_000, floorAreaRatio: 1.5, buildingHeightLimitMm: null };

  it("fills empty fields from the file and names them", () => {
    expect(prefillFromSite(EMPTY_PROJECT, site)).toEqual({
      project: { ...EMPTY_PROJECT, plotAreaMm2: 500_000_000, permissibleFsi: 1.5 },
      filled: ["Plot area", "Permissible FSI"],
    });
  });

  it("never overwrites what the user typed", () => {
    const typed = { ...EMPTY_PROJECT, plotAreaMm2: 300_000_000 };
    expect(prefillFromSite(typed, site)).toEqual({ project: { ...typed, permissibleFsi: 1.5 }, filled: ["Permissible FSI"] });
  });

  it("does nothing when the file declares nothing", () => {
    expect(prefillFromSite(EMPTY_PROJECT, { totalAreaMm2: null, floorAreaRatio: null, buildingHeightLimitMm: null })).toEqual({ project: EMPTY_PROJECT, filled: [] });
  });
});
