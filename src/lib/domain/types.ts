/**
 * Shared domain types. Plain data only: no web-ifc, three.js or React imports (enforced by lint).
 *
 * Conventions used everywhere downstream of the parser:
 *  - lengths are millimetres, areas are square millimetres
 *  - coordinates use IFC's own axes: X east, Y north, Z up (the parser undoes web-ifc's Y-up output, see lib/ifc/geometry.ts)
 */

/** Everything the viewer needs to draw one IFC element. Typed arrays can be transferred to/from a Web Worker without copying. */
export interface ElementMesh {
  /** Same id as the element in the normalized building model (String(expressId)). */
  elementId: string;
  /** web-ifc handle. */
  expressId: number;
  /** e.g. "IfcWall". Handy for the viewer and for summaries. */
  ifcType: string;
  /** xyz triplets in millimetres (IFC axes, Z up). */
  positions: Float32Array;
  /** Triangle vertex indices into `positions`. */
  indices: Uint32Array;
  /** IFC surface colour, RGBA, each 0..1. Taken from the placed geometry with the most triangles. */
  color: [number, number, number, number];
}
