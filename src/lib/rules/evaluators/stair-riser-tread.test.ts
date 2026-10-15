import { describe, expect, it } from "vitest";
import { makeStairFlight } from "@/lib/domain/fixtures/builders";
import { compliantModel } from "@/lib/domain/fixtures/models";
import type { BuildingModel } from "@/lib/domain/types";
import { RuleParamError } from "../params";
import type { RuleParams } from "../types";
import { evaluateStairRiserTread } from "./stair-riser-tread";

const PARAMS: RuleParams = { maxRiserHeightMm: 190, minTreadDepthMm: 250, maxDeclaredToGeometryRatio: 1.5, allowGeometryFallback: true };
const withFlights = (...flights: ReturnType<typeof makeStairFlight>[]): BuildingModel => ({ ...compliantModel(), stairFlights: flights });
/** A flight whose total rise (the box height) is `rise` mm. */
const rise = (dz: number) => ({ x: 0, y: 0, z: 0, dx: 4000, dy: 1000, dz });

describe("stair-riser-tread", () => {
  it("PASS: a comfortable stair is checked and not reported", () => {
    const out = evaluateStairRiserTread(withFlights(makeStairFlight(1, { riserCount: 16, declaredRiserHeightMm: 175, declaredTreadLengthMm: 250, box: rise(2800) })), PARAMS);
    expect(out.checkedElementIds).toEqual(["1"]);
    expect(out.findings).toEqual([]);
    expect(out.notes).toEqual([]);
    expect(out.fallbackElementIds).toEqual([]);
  });

  it("FAIL (riser): too-high risers are a 'max' violation with an explanation", () => {
    const out = evaluateStairRiserTread(withFlights(makeStairFlight(1, { name: "Main stair", riserCount: 16, declaredRiserHeightMm: 220, declaredTreadLengthMm: 280, box: rise(3520) })), PARAMS);
    expect(out.findings).toHaveLength(1);
    expect(out.findings[0]).toMatchObject({ elementId: "1", measured: 220, required: 190, unit: "mm", comparison: "max", valueSource: "ifc" });
    expect(out.findings[0].message).toBe('Stair flight "Main stair" has a riser height of 220 mm, above the allowed maximum of 190 mm. Source: IFC RiserHeight.');
  });

  it("FAIL (tread): shallow treads are a 'min' violation", () => {
    const out = evaluateStairRiserTread(withFlights(makeStairFlight(1, { riserCount: 16, declaredRiserHeightMm: 170, declaredTreadLengthMm: 200, box: rise(2720) })), PARAMS);
    expect(out.findings).toHaveLength(1);
    expect(out.findings[0]).toMatchObject({ measured: 200, required: 250, comparison: "min", valueSource: "ifc" });
    expect(out.findings[0].message).toMatch(/tread depth of 200 mm, below the required minimum of 250 mm/);
  });

  it("a flight failing both gives two violations on the same element", () => {
    const out = evaluateStairRiserTread(withFlights(makeStairFlight(1, { riserCount: 16, declaredRiserHeightMm: 220, declaredTreadLengthMm: 200, box: rise(3520) })), PARAMS);
    expect(out.findings.map((f) => f.comparison).sort()).toEqual(["max", "min"]);
    expect(out.checkedElementIds).toEqual(["1"]); // still one checked element
  });

  it("boundary: exactly the limits pass", () => {
    const out = evaluateStairRiserTread(withFlights(makeStairFlight(1, { riserCount: 10, declaredRiserHeightMm: 190, declaredTreadLengthMm: 250, box: rise(1900) })), PARAMS);
    expect(out.findings).toEqual([]);
  });

  it("DATA TRAP (the real Duplex bug): a declared riser of 636 mm against a 190 mm geometry is NOT trusted; geometry is used, with a note", () => {
    const flight = makeStairFlight(1, { name: "Stair", riserCount: 16, declaredRiserHeightMm: 636, declaredTreadLengthMm: 820, box: rise(3050) });
    const out = evaluateStairRiserTread(withFlights(flight), PARAMS);
    // geometry riser = 3050 / 16 = 190.6 mm > 190: a violation, but of the MEASURED value, not of the bogus declared one
    expect(out.findings).toHaveLength(1);
    expect(out.findings[0]).toMatchObject({ comparison: "max", valueSource: "geometry" });
    expect(out.findings[0].measured).toBeCloseTo(190.625, 3);
    expect(out.findings[0].message).toMatch(/declared RiserHeight of 636 mm contradicts the model/);
    expect(out.fallbackElementIds).toEqual(["1"]);
    expect(out.notes.map((n) => n.message).join(" ")).toMatch(/disagrees with the model's geometry.*factor of 3\.34/);
  });

  it("DATA TRAP: when the disagreement is the feet/metre factor, the declared TreadLength is distrusted too (a tread of 820 mm would otherwise hide a bug)", () => {
    const flight = makeStairFlight(1, { riserCount: 16, declaredRiserHeightMm: 636, declaredTreadLengthMm: 100, box: rise(3050) }); // tread 100 mm would FAIL if trusted
    const out = evaluateStairRiserTread(withFlights(flight), PARAMS);
    expect(out.findings.every((f) => f.comparison === "max")).toBe(true); // no tread finding at all
    expect(out.notes.map((n) => n.message).join(" ")).toMatch(/3\.28 \(feet per metre\).*TreadLength was not trusted/);
  });

  it("a disagreement that is NOT the feet/metre factor leaves the declared tread in use", () => {
    const flight = makeStairFlight(1, { riserCount: 16, declaredRiserHeightMm: 400, declaredTreadLengthMm: 200, box: rise(3200) }); // geometry 200: ratio 2
    const out = evaluateStairRiserTread(withFlights(flight), PARAMS);
    expect(out.findings.some((f) => f.comparison === "min" && f.measured === 200)).toBe(true);
    expect(out.notes.map((n) => n.message).join(" ")).not.toMatch(/feet per metre/);
  });

  it("a declared riser inside the tolerance of the geometry is trusted as declared", () => {
    const flight = makeStairFlight(1, { riserCount: 16, declaredRiserHeightMm: 175, declaredTreadLengthMm: 250, box: rise(3000) }); // geometry 187.5: ratio 1.07
    const out = evaluateStairRiserTread(withFlights(flight), PARAMS);
    expect(out.fallbackElementIds).toEqual([]);
    expect(out.notes).toEqual([]);
  });

  it("GEOMETRY FALLBACK: with no declared riser the model's rise / risers is used and flagged", () => {
    const out = evaluateStairRiserTread(withFlights(makeStairFlight(1, { riserCount: 10, declaredTreadLengthMm: 280, box: rise(2200) })), PARAMS);
    expect(out.findings[0]).toMatchObject({ measured: 220, valueSource: "geometry", comparison: "max" });
    expect(out.findings[0].message).toMatch(/because the IFC file has no RiserHeight/);
    expect(out.fallbackElementIds).toEqual(["1"]);
  });

  it("a declared riser with nothing to cross-check against is used, and says it was not cross-checked", () => {
    const out = evaluateStairRiserTread(withFlights(makeStairFlight(1, { declaredRiserHeightMm: 220, declaredTreadLengthMm: 280 })), PARAMS);
    expect(out.findings[0].message).toMatch(/not cross-checked/);
    expect(out.findings[0].valueSource).toBe("ifc");
  });

  it("a missing tread is a NOTE, and the riser is still checked", () => {
    const out = evaluateStairRiserTread(withFlights(makeStairFlight(1, { riserCount: 16, declaredRiserHeightMm: 175, box: rise(2800) })), PARAMS);
    expect(out.checkedElementIds).toEqual(["1"]);
    expect(out.notes[0].message).toMatch(/no TreadLength.*tread depth was not checked/);
    expect(out.skipped).toEqual([]);
  });

  it("SKIPPED: a flight with no riser data and no tread is reported with a reason", () => {
    const out = evaluateStairRiserTread(withFlights(makeStairFlight(1, { name: "Ghost stair" })), PARAMS);
    expect(out.checkedElementIds).toEqual([]);
    expect(out.skipped).toEqual([{ elementId: "1", elementName: "Ghost stair", reason: "Neither a usable riser height nor a tread length is available for this flight." }]);
  });

  it("zero values are treated as missing, and a riser count of 0 gives no geometry riser", () => {
    const out = evaluateStairRiserTread(withFlights(makeStairFlight(1, { riserCount: 0, declaredRiserHeightMm: 0, declaredTreadLengthMm: 0, box: rise(3000) })), PARAMS);
    expect(out.skipped).toHaveLength(1);
  });

  it("with the geometry fallback off, a flight with only geometry is skipped (but a declared riser is still used)", () => {
    const off = { ...PARAMS, allowGeometryFallback: false };
    expect(evaluateStairRiserTread(withFlights(makeStairFlight(1, { riserCount: 10, box: rise(2200) })), off).skipped).toHaveLength(1);
    expect(evaluateStairRiserTread(withFlights(makeStairFlight(1, { riserCount: 10, declaredRiserHeightMm: 220, declaredTreadLengthMm: 300, box: rise(2200) })), off).findings).toHaveLength(1);
  });

  it("a model with no stairs gives an empty outcome", () => {
    expect(evaluateStairRiserTread(withFlights(), PARAMS)).toEqual({ checkedElementIds: [], fallbackElementIds: [], notApplicableElementIds: [], findings: [], skipped: [], notes: [] });
  });

  it("rejects bad parameters", () => {
    expect(() => evaluateStairRiserTread(withFlights(), { ...PARAMS, maxDeclaredToGeometryRatio: 1 })).toThrow(/at least 1.05/);
    expect(() => evaluateStairRiserTread(withFlights(), { ...PARAMS, minTreadDepthMm: "x" })).toThrow(RuleParamError);
  });
});
