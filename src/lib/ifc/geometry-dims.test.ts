import { describe, expect, it } from "vitest";
import { computeMeshMetrics, convexHull, lowestPlaneTriangles, minAreaRectangle } from "./geometry-dims";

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

describe("computeMeshMetrics: the fast path gives the same answer as a brute-force reference", () => {
  /** Reference: smallest enclosing rectangle by trying every pair of points as an edge direction, with no de-duplication or filtering. */
  function bruteForce(points: [number, number][]): { long: number; short: number } {
    let best = { area: Infinity, long: 0, short: 0 };
    for (let i = 0; i < points.length; i++) {
      for (let j = i + 1; j < points.length; j++) {
        const dx = points[j][0] - points[i][0], dy = points[j][1] - points[i][1];
        const len = Math.hypot(dx, dy);
        if (len < 1e-9) continue;
        const ux = dx / len, uy = dy / len;
        let minU = Infinity, maxU = -Infinity, minV = Infinity, maxV = -Infinity;
        for (const [x, y] of points) {
          const u = x * ux + y * uy, v = -x * uy + y * ux;
          minU = Math.min(minU, u); maxU = Math.max(maxU, u); minV = Math.min(minV, v); maxV = Math.max(maxV, v);
        }
        const a = maxU - minU, b = maxV - minV;
        if (a * b < best.area) best = { area: a * b, long: Math.max(a, b), short: Math.min(a, b) };
      }
    }
    return best;
  }

  /** A small deterministic pseudo-random generator, so a failure can be reproduced. */
  const rng = (seed: number) => () => ((seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296);

  it("matches on random convex-ish shapes with MANY interior points (the case the filter is built for)", () => {
    const random = rng(42);
    for (let trial = 0; trial < 25; trial++) {
      const n = 80 + Math.floor(random() * 120);
      const angle = random() * Math.PI;
      const a = 500 + random() * 4000, b = 200 + random() * 2000;
      const pts: [number, number][] = [];
      for (let i = 0; i < n; i++) {
        const t = random() * Math.PI * 2, r = Math.sqrt(random()); // uniform inside an ellipse
        const x = Math.cos(t) * a * r, y = Math.sin(t) * b * r;
        pts.push([x * Math.cos(angle) - y * Math.sin(angle) + 10000, x * Math.sin(angle) + y * Math.cos(angle) - 5000]);
      }
      const positions = new Float32Array(pts.flatMap(([x, y]) => [x, y, 0, x, y, 100]));
      const indices = new Uint32Array(positions.length / 3);
      for (let i = 0; i < indices.length; i++) indices[i] = i;
      const fast = computeMeshMetrics({ positions, indices })!;
      // reference on the same float32-rounded points
      const ref = bruteForce(pts.map(([x, y]) => [Math.fround(x), Math.fround(y)]));
      expect(fast.dims.widthMm).toBeCloseTo(ref.long, 0);
      expect(fast.dims.depthMm).toBeCloseTo(ref.short, 0);
    }
  });

  it("matches on a regular polygon (many points ON the hull) and on duplicated vertices", () => {
    const pts: [number, number][] = Array.from({ length: 120 }, (_, i) => [Math.cos((i / 120) * Math.PI * 2) * 1500, Math.sin((i / 120) * Math.PI * 2) * 1500]);
    const doubled = [...pts, ...pts, ...pts]; // each corner three times, as web-ifc does
    const positions = new Float32Array(doubled.flatMap(([x, y]) => [x, y, 0]));
    const indices = new Uint32Array(doubled.length).map((_, i) => i);
    const fast = computeMeshMetrics({ positions, indices })!;
    const ref = bruteForce(pts.map(([x, y]) => [Math.fround(x), Math.fround(y)]));
    expect(fast.dims.widthMm).toBeCloseTo(ref.long, 0);
    expect(fast.dims.depthMm).toBeCloseTo(ref.short, 0);
    // A 120-sided polygon inscribed in a circle of radius 1500 mm is a hair narrower than the circle's 3000 mm (2998.97 mm).
    expect(fast.dims.widthMm).toBeGreaterThan(2998);
    expect(fast.dims.widthMm).toBeLessThan(3000);
  });

  it("an enormous element (wider than the hash range) still measures correctly", () => {
    const w = 8_000_000; // 8 km in mm: beyond the 6.7 km hash span, so de-duplication is skipped for it
    const positions = new Float32Array([0, 0, 0, w, 0, 0, w, 1000, 0, 0, 1000, 0]);
    const m = computeMeshMetrics({ positions, indices: new Uint32Array([0, 1, 2, 0, 2, 3]) })!;
    expect(m.dims.widthMm).toBeCloseTo(w, -1);
    expect(m.dims.depthMm).toBeCloseTo(1000, 0);
  });

  it("is fast on one big complex element (200,000 vertices)", () => {
    const n = 200000, positions = new Float32Array(n * 3), indices = new Uint32Array(n);
    for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2 * 50; positions[i * 3] = Math.cos(a) * (1000 + (i % 97)); positions[i * 3 + 1] = Math.sin(a) * (1000 + (i % 89)); positions[i * 3 + 2] = (i % 13) * 10; indices[i] = i; }
    const start = performance.now();
    computeMeshMetrics({ positions, indices });
    expect(performance.now() - start).toBeLessThan(250); // about 100 ms now (worst case: a ring of distinct points); it was 377 ms before the optimisation
  });
});

describe("lowestPlaneTriangles", () => {
  const area = (t: number[]) => {
    let sum = 0;
    for (let i = 0; i < t.length; i += 6) sum += Math.abs((t[i + 2] - t[i]) * (t[i + 5] - t[i + 1]) - (t[i + 4] - t[i]) * (t[i + 3] - t[i + 1])) / 2;
    return sum;
  };

  it("returns only the underside, flattened to plan, with the same area as the footprint", () => {
    const mesh = prism([[0, 0], [4000, 0], [4000, 3000], [0, 3000]], 100, 300);
    const triangles = lowestPlaneTriangles(mesh);
    expect(triangles.length).toBe(2 * 6); // the two bottom triangles, not the top
    expect(area(triangles)).toBeCloseTo(12_000_000, 0);
    expect(area(triangles)).toBeCloseTo(computeMeshMetrics(mesh)!.dims.footprintAreaMm2!, 0);
  });

  it("is empty for an empty mesh", () => {
    expect(lowestPlaneTriangles({ positions: new Float32Array(), indices: new Uint32Array() })).toEqual([]);
  });
});
