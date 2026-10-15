import { describe, expect, it } from "vitest";
import { memberOfTriangle, sameMembers } from "./batching";

const starts = (...values: number[]) => new Uint32Array(values);

describe("memberOfTriangle", () => {
  // three members with 5, 3 and 4 triangles: starts 0, 5, 8; total 12
  const t = starts(0, 5, 8, 12);

  it("finds the owner of every triangle, including both ends of each member", () => {
    const expected = [0, 0, 0, 0, 0, 1, 1, 1, 2, 2, 2, 2];
    for (let face = 0; face < 12; face++) expect(memberOfTriangle(t, face)).toBe(expected[face]);
  });

  it("works with a single member", () => {
    expect(memberOfTriangle(starts(0, 7), 0)).toBe(0);
    expect(memberOfTriangle(starts(0, 7), 6)).toBe(0);
  });

  it("skips members that have no triangles (they share a start with the next member)", () => {
    const withEmpty = starts(0, 0, 5, 5, 8); // members: 0 (empty), 1 (5 tris), 2 (empty), 3 (3 tris)
    expect(memberOfTriangle(withEmpty, 0)).toBe(1);
    expect(memberOfTriangle(withEmpty, 4)).toBe(1);
    expect(memberOfTriangle(withEmpty, 5)).toBe(3);
    expect(memberOfTriangle(withEmpty, 7)).toBe(3);
  });

  it("agrees with a plain linear search on a large random layout", () => {
    let seed = 7;
    const random = () => ((seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296);
    const counts = Array.from({ length: 5000 }, () => Math.floor(random() * 30)); // some members have 0 triangles
    const triStarts = new Uint32Array(counts.length + 1);
    counts.forEach((c, i) => (triStarts[i + 1] = triStarts[i] + c));
    const linear = (face: number) => { let owner = 0; for (let k = 0; k < counts.length; k++) if (triStarts[k] <= face) owner = k; return owner; };
    for (let n = 0; n < 500; n++) {
      const face = Math.floor(random() * triStarts[counts.length]);
      expect(memberOfTriangle(triStarts, face)).toBe(linear(face));
    }
  });
});

describe("sameMembers", () => {
  it("is true only for the same members in the same order", () => {
    expect(sameMembers([1, 2, 3], [1, 2, 3])).toBe(true);
    expect(sameMembers([1, 2, 3], [1, 3, 2])).toBe(false);
    expect(sameMembers([1, 2], [1, 2, 3])).toBe(false);
    expect(sameMembers([], [])).toBe(true);
  });
});
