import { describe, expect, it } from "vitest";
import { computeMeshMetrics, convexHull, minAreaRectangle } from "./geometry-dims";

/** Build a closed prism mesh from a plan polygon (counter-clockwise), extruded from z0 to z1. */
function prism(polygon: [number, number][], z0: number, z1: number) {
  const n = polygon.length;
  const positions: number[] = [];
  for (const [x, y] of polygon) positions.push(x, y, z0);
  for (const [x, y] of polygon) positions.push(x, y, z1);
  const indices: number[] = [];
  for (let i = 1; i < n - 1; i++) {
    indices.push(0, i + 1, i); // bottom (fan; works for convex and for the L-shape below via explicit triangles)
    indices.push(n, n + i, n + i + 1); // top
  }
  return { positions: new Float32Array(positions), indices: new Uint32Array(indices) };
}

const rotate = (pts: [number, number][], deg: number): [number, number][] => {
  const r = (deg * Math.PI) / 180;
  return pts.map(([x, y]) => [x * Math.cos(r) - y * Math.sin(r), x * Math.sin(r) + y * Math.cos(r)]);
};

describe("convexHull / minAreaRectangle", () => {
  it("hull of a square with an interior point ignores the interior point", () => {
    const hull = convexHull([[0, 0], [10, 0], [10, 10], [0, 10], [5, 5]]);
    expect(hull).toHaveLength(4);
  });

  it("finds the true sides of a rectangle rotated 30 degrees (axis-aligned box would be wider)", () => {
    const rect = rotate([[0, 0], [900, 0], [900, 40], [0, 40]], 30);
    const { long, short } = minAreaRectangle(rect);
    expect(long).toBeCloseTo(900, 3);
    expect(short).toBeCloseTo(40, 3);
    const xs = rect.map((p) => p[0]);
    expect(Math.max(...xs) - Math.min(...xs)).toBeGreaterThan(780); // sanity: the axis-aligned extent is different
  });

  it("handles degenerate input: a segment and a single point", () => {
    expect(minAreaRectangle([[0, 0], [3, 4]])).toEqual({ long: 5, short: 0 });
    expect(minAreaRectangle([[1, 1]])).toEqual({ long: 0, short: 0 });
    expect(minAreaRectangle([])).toEqual({ long: 0, short: 0 });
  });
});

describe("computeMeshMetrics", () => {
  it("measures a 4000 x 3000 room 2700 high: dims and floor area", () => {
    const m = computeMeshMetrics(prism([[0, 0], [4000, 0], [4000, 3000], [0, 3000]], 100, 2800))!;
    expect(m.dims.widthMm).toBeCloseTo(4000, 1);
    expect(m.dims.depthMm).toBeCloseTo(3000, 1);
    expect(m.dims.heightMm).toBeCloseTo(2700, 1);
    expect(m.dims.footprintAreaMm2).toBeCloseTo(12_000_000, -2);
    expect(m.bbox.min).toEqual({ x: 0, y: 0, z: 100 });
    expect(m.bbox.max).toEqual({ x: 4000, y: 3000, z: 2800 });
  });

  it("measures a rotated door leaf by its own width, not its axis-aligned width", () => {
    const door = computeMeshMetrics(prism(rotate([[0, 0], [900, 0], [900, 40], [0, 40]], 30), 0, 2100))!;
    expect(door.dims.widthMm).toBeCloseTo(900, 0);
    expect(door.dims.depthMm).toBeCloseTo(40, 0);
    expect(door.dims.heightMm).toBeCloseTo(2100, 1);
  });

  it("gets the floor area of an L-shaped room exactly (a bounding rectangle would overstate it)", () => {
    // L: 4000 x 4000 square minus its top-right 2000 x 2000 corner = 12 m^2. Triangulated by hand (3 squares of 2000 x 2000).
    const L: [number, number][] = [[0, 0], [4000, 0], [4000, 2000], [2000, 2000], [2000, 4000], [0, 4000]];
    const positions = new Float32Array([...L.flatMap(([x, y]) => [x, y, 0]), ...L.flatMap(([x, y]) => [x, y, 2500])]);
    // bottom triangles covering the L: (0,1,2)+(0,2,3) cover the lower strip & middle block, (0,3,4)+(0,4,5) the upper-left block
    const indices = new Uint32Array([0, 1, 2, 0, 2, 3, 0, 3, 4, 0, 4, 5, 6, 7, 8, 6, 8, 9, 6, 9, 10, 6, 10, 11]);
    const m = computeMeshMetrics({ positions, indices })!;
    expect(m.dims.footprintAreaMm2).toBeCloseTo(12_000_000, -2);
    expect(m.dims.widthMm * m.dims.depthMm).toBeCloseTo(16_000_000, -2); // the enclosing rectangle is 16 m^2: the wrong answer to use
  });

  it("reports no footprint when nothing lies on a flat bottom, and null for an empty mesh", () => {
    const tilted = { positions: new Float32Array([0, 0, 0, 1000, 0, 500, 0, 1000, 1000]), indices: new Uint32Array([0, 1, 2]) };
    expect(computeMeshMetrics(tilted)!.dims.footprintAreaMm2).toBeNull();
    expect(computeMeshMetrics({ positions: new Float32Array(0), indices: new Uint32Array(0) })).toBeNull();
  });
});
