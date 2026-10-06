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

/** Vertices closer than this to the lowest point count as "on the floor" when measuring footprint (mm). */
const FLOOR_TOLERANCE_MM = 2;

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

  // Plan outline: de-duplicate vertices (web-ifc repeats them per face) before building the hull.
  const seen = new Set<string>();
  const planPoints: Point[] = [];
  for (let i = 0; i < p.length; i += 3) {
    const key = `${p[i].toFixed(1)},${p[i + 1].toFixed(1)}`;
    if (!seen.has(key)) {
      seen.add(key);
      planPoints.push([p[i], p[i + 1]]);
    }
  }
  const rect = minAreaRectangle(planPoints);

  let footprint = 0;
  const idx = mesh.indices;
  for (let t = 0; t + 2 < idx.length; t += 3) {
    const a = idx[t] * 3, b = idx[t + 1] * 3, c = idx[t + 2] * 3;
    if (p[a + 2] > minZ + FLOOR_TOLERANCE_MM || p[b + 2] > minZ + FLOOR_TOLERANCE_MM || p[c + 2] > minZ + FLOOR_TOLERANCE_MM) continue;
    footprint += Math.abs((p[b] - p[a]) * (p[c + 1] - p[a + 1]) - (p[c] - p[a]) * (p[b + 1] - p[a + 1])) / 2;
  }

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
