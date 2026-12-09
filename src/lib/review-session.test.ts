import { describe, expect, it } from "vitest";
import { EMPTY_PROJECT } from "./domain/project";
import { defaultRuleDefinitions } from "./rules/config";
import { parseReview, reviewModelHash, serializeReview, type ReviewSession } from "./review-session";

function session(): ReviewSession {
  const rules = defaultRuleDefinitions();
  const door = rules.find((rule) => rule.id === "door-clear-width")!;
  door.params.minWidthMm = 850;
  door.enabled = true;
  return {
    model: { name: "housing.ifc", sha256: "a".repeat(64) },
    project: { ...EMPTY_PROJECT, plinthDatum: "high-flood", plinthClearanceMm: -25, roomUses: { "42": "combined" } },
    review: { title: "Scheme A", reviewer: "Reviewer", notes: "Confirm finished wall faces on A-201." },
    rules,
  };
}

describe("saved reviews", () => {
  it("restores the exact inputs, room uses, editable switches and limits, and reviewer notes", () => {
    const review = session();
    expect(parseReview(serializeReview(review))).toEqual(review);
  });

  it("does not accept a changed sourced threshold", () => {
    const review = session();
    review.rules.find((rule) => rule.id === "udcpr-plinth")!.params.minAboveGroundMm = 200;
    expect(() => parseReview(serializeReview(review))).toThrow(/setting for Building plinth height/);
  });

  it("rejects a report, invalid room use and missing plinth datum", () => {
    const json = JSON.parse(serializeReview(session()));
    expect(() => parseReview(JSON.stringify({ ...json, format: "bim-code-compliance-report" }))).toThrow(/Articuno review file/);
    expect(() => parseReview(JSON.stringify({ ...json, project: { ...json.project, roomUses: { 42: "invalid" } } }))).toThrow(/invalid room assignment/);
    expect(() => parseReview(JSON.stringify({ ...json, project: { ...json.project, plinthDatum: null } }))).toThrow(/plinth reference/);
  });

  it("identifies different IFC bytes without relying on the filename", async () => {
    const encode = (text: string) => new TextEncoder().encode(text).buffer;
    expect(await reviewModelHash(encode("abc"))).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
    expect(await reviewModelHash(encode("abc"))).not.toBe(await reviewModelHash(encode("abd")));
  });
});
