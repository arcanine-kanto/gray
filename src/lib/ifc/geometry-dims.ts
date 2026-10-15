/**
 * Sizes measured from a mesh (millimetres, IFC axes): the geometry FALLBACK for values an IFC file does not declare.
 * Pure functions on typed arrays: no web-ifc, no three.js.
 *
 * Why an *oriented* rectangle: a door leaf rotated 30 degrees in plan has an axis-aligned box that is wider than the door
 * really is. We find the smallest rectangle (in plan) that encloses the element at any rotation; its sides are the true
 * width and thickness. (Convex hull + testing each hull edge as the rectangle's orientation: the classic exact method.)
 */
import type { Box3, ElementMesh, GeometryDims } from "@/lib/domain/types";

type Point = readonly [number, number];

/** Andrew's monotone chain. Returns hull vertices counter-clockwise, without repeating the first. */
export function convexHull(points: Point[]): Point[] {
  if (points.length < 3) return [...points];
  const sorted = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o: Point, a: Point, b: Point) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lower: Point[] = [];
  for (const p of sorted) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) lower.pop();
    lower.push(p);
  }
  const upper: Point[] = [];
  for (let i = sorted.length - 1; i >= 0; i--) {
    const p = sorted[i];
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) upper.pop();
    upper.push(p);
  }
  lower.pop();
  upper.pop();
  return lower.concat(upper);
}

/** Sides of the smallest-area rectangle enclosing the points, longer side first. */
export function minAreaRectangle(points: Point[]): { long: number; short: number } {
  const hull = convexHull(points);
  if (hull.length === 0) return { long: 0, short: 0 };
  if (hull.length < 3) {
    // A point or a line segment.
    const xs = hull.map((p) => p[0]);
    const ys = hull.map((p) => p[1]);
    return { long: Math.hypot(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)), short: 0 };
  }
  let best = { area: Infinity, long: 0, short: 0 };
  for (let i = 0; i < hull.length; i++) {
    const [ax, ay] = hull[i];
    const [bx, by] = hull[(i + 1) % hull.length];
    const length = Math.hypot(bx - ax, by - ay);
    if (length === 0) continue;
    const ux = (bx - ax) / length; // unit vector along this hull edge
    const uy = (by - ay) / length;
    let minU = Infinity, maxU = -Infinity, minV = Infinity, maxV = -Infinity;
    for (const [px, py] of hull) {
      const u = (px - ax) * ux + (py - ay) * uy; // coordinate along the edge
      const v = -(px - ax) * uy + (py - ay) * ux; // coordinate across it
      if (u < minU) minU = u;
      if (u > maxU) maxU = u;
      if (v < minV) minV = v;
      if (v > maxV) maxV = v;
    }
    const a = maxU - minU;
    const b = maxV - minV;
    if (a * b < best.area) best = { area: a * b, long: Math.max(a, b), short: Math.min(a, b) };
  }
  return { long: best.long, short: best.short };
}

/**
 * The plan points that could possibly lie on the convex hull, found cheaply. Two reductions, both exact (they never drop a hull vertex):
 *  1. de-duplicate: web-ifc repeats a corner once per face (a box has 24 vertices for 8 corners). Points are snapped to a 0.1 mm grid and
 *     hashed as ONE NUMBER (a string key per vertex was the slowest line of the whole extraction on big meshes);
 *  2. discard points strictly inside the octagon made of the 8 extreme points (leftmost, topmost, ..., and the four diagonal extremes):
 *     a point inside a convex polygon whose corners are themselves points of the set is never a hull vertex. For curved, detailed elements
 *     this removes nearly every point in one linear pass.
 * The result is then small enough for the exact hull.
 */
const GRID = 10; // snap to 0.1 mm
const HASH_SPAN = 2 ** 26; // snapped coordinates (relative to the minimum) must stay below this: 6.7 km at 0.1 mm

function planOutlineCandidates(p: Float32Array, minX: number, minY: number): Point[] {
  const count = p.length / 3;
  const baseX = Math.round(minX * GRID);
  const baseY = Math.round(minY * GRID);

  // Hash every vertex to ONE number that orders by x, then y. Sorting these numbers with the engine's native numeric sort gives the points
  // sorted and (after skipping equal neighbours) de-duplicated, far faster than sorting an array of [x, y] pairs.
  const keys = new Float64Array(count);
  let inRange = true;
  for (let i = 0, k = 0; i < p.length; i += 3, k++) {
    const qx = Math.round(p[i] * GRID) - baseX;
    const qy = Math.round(p[i + 1] * GRID) - baseY;
    if (qx < 0 || qy < 0 || qx >= HASH_SPAN || qy >= HASH_SPAN) {
      inRange = false; // an element wider than 6.7 km: do not risk a hash collision
      break;
    }
    keys[k] = qx * HASH_SPAN + qy; // < 2^52: exact in a double
  }
  if (!inRange) {
    const raw: Point[] = [];
    for (let i = 0; i < p.length; i += 3) raw.push([p[i], p[i + 1]]);
    return raw; // correct but unreduced: convexHull sorts them
  }
  keys.sort();
  const xs = new Float64Array(count);
  const ys = new Float64Array(count);
  let n = 0;
  for (let k = 0; k < count; k++) {
    if (k > 0 && keys[k] === keys[k - 1]) continue;
    const qx = Math.floor(keys[k] / HASH_SPAN);
    xs[n] = (baseX + qx) / GRID;
    ys[n] = (baseY + (keys[k] - qx * HASH_SPAN)) / GRID;
    n++;
  }
  const toPoints = (indices?: Int32Array | number[]): Point[] => {
    const out: Point[] = [];
    if (indices) for (const i of indices) out.push([xs[i], ys[i]]);
    else for (let i = 0; i < n; i++) out.push([xs[i], ys[i]]);
    return out;
  };
  if (n < 64) return toPoints();

  // The 8 extreme points: min and max of x, y, x+y and x-y (typed arrays and inline arithmetic: this loop runs once per vertex).
  let minXi = 0, maxXi = 0, minYi = 0, maxYi = 0, minSi = 0, maxSi = 0, minDi = 0, maxDi = 0;
  for (let i = 1; i < n; i++) {
    const x = xs[i], y = ys[i];
    if (x < xs[minXi]) minXi = i;
    if (x > xs[maxXi]) maxXi = i;
    if (y < ys[minYi]) minYi = i;
    if (y > ys[maxYi]) maxYi = i;
    if (x + y < xs[minSi] + ys[minSi]) minSi = i;
    if (x + y > xs[maxSi] + ys[maxSi]) maxSi = i;
    if (x - y < xs[minDi] - ys[minDi]) minDi = i;
    if (x - y > xs[maxDi] - ys[maxDi]) maxDi = i;
  }
  const octagon = convexHull([minXi, maxXi, minYi, maxYi, minSi, maxSi, minDi, maxDi].map((i): Point => [xs[i], ys[i]]));
  if (octagon.length < 3) return toPoints();

  // Keep a point unless it is strictly inside every edge of the octagon (counter-clockwise: inside means cross > 0).
  const m = octagon.length;
  const kept: number[] = [];
  for (let i = 0; i < n; i++) {
    const x = xs[i], y = ys[i];
    let inside = true;
    for (let e = 0; e < m; e++) {
      const a = octagon[e], b = octagon[e + 1 === m ? 0 : e + 1];
      if ((b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0]) <= 0) {
        inside = false; // on or outside an edge: might be a hull vertex
        break;
      }
    }
    if (!inside) kept.push(i);
  }
  return toPoints(kept);
}

/** Vertices closer than this to the lowest point count as "on the floor" when measuring footprint (mm). */
const FLOOR_TOLERANCE_MM = 2;

/** Calls `visit` with the position offsets (into `p`) of each triangle lying on the plane z = minZ. */
function forEachLowestTriangle(p: Float32Array, idx: Uint32Array, minZ: number, visit: (a: number, b: number, c: number) => void): void {
  for (let t = 0; t + 2 < idx.length; t += 3) {
    const a = idx[t] * 3, b = idx[t + 1] * 3, c = idx[t + 2] * 3;
    if (p[a + 2] > minZ + FLOOR_TOLERANCE_MM || p[b + 2] > minZ + FLOOR_TOLERANCE_MM || p[c + 2] > minZ + FLOOR_TOLERANCE_MM) continue;
    visit(a, b, c);
  }
}

/** The triangles on a mesh's lowest plane, flattened to plan: x1,y1,x2,y2,x3,y3 per triangle (mm). Empty if the mesh has no vertices. */
export function lowestPlaneTriangles(mesh: Pick<ElementMesh, "positions" | "indices">): number[] {
  const p = mesh.positions;
  let minZ = Infinity;
  for (let i = 2; i < p.length; i += 3) if (p[i] < minZ) minZ = p[i];
  const out: number[] = [];
  if (minZ === Infinity) return out;
  forEachLowestTriangle(p, mesh.indices, minZ, (a, b, c) => out.push(p[a], p[a + 1], p[b], p[b + 1], p[c], p[c + 1]));
  return out;
}

/**
 * Bounds and sizes for one element's mesh. Null if the mesh has no vertices.
 *
 * Footprint area = sum of the projected area of every triangle lying on the element's lowest plane.
 * Triangle winding is not trusted (real IFC files are inconsistent), so the area is taken as an absolute value.
 */
export function computeMeshMetrics(mesh: Pick<ElementMesh, "positions" | "indices">): { bbox: Box3; dims: GeometryDims } | null {
  const p = mesh.positions;
  if (p.length < 3) return null;

  let minX = Infinity, minY = Infinity, minZ = Infinity;
  let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
  for (let i = 0; i < p.length; i += 3) {
    if (p[i] < minX) minX = p[i];
    if (p[i] > maxX) maxX = p[i];
    if (p[i + 1] < minY) minY = p[i + 1];
    if (p[i + 1] > maxY) maxY = p[i + 1];
    if (p[i + 2] < minZ) minZ = p[i + 2];
    if (p[i + 2] > maxZ) maxZ = p[i + 2];
  }

  const rect = minAreaRectangle(planOutlineCandidates(p, minX, minY));

  let footprint = 0;
  forEachLowestTriangle(p, mesh.indices, minZ, (a, b, c) => {
    footprint += Math.abs((p[b] - p[a]) * (p[c + 1] - p[a + 1]) - (p[c] - p[a]) * (p[b + 1] - p[a + 1])) / 2;
  });

  return {
    bbox: { min: { x: minX, y: minY, z: minZ }, max: { x: maxX, y: maxY, z: maxZ } },
    dims: {
      widthMm: rect.long,
      depthMm: rect.short,
      heightMm: maxZ - minZ,
      footprintAreaMm2: footprint > 0 ? footprint : null,
    },
  };
}
