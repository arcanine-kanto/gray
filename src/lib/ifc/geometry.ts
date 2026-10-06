/**
 * Pure geometry helpers for the parser layer (no web-ifc import, so they are unit-testable without WASM).
 *
 * What web-ifc gives us, VERIFIED empirically in Phase 2 (see docs/PHASE-2-REPORT.md):
 *  - with its default "linear scaling" every length is in METRES, whatever unit the IFC file declares
 *    (checked with files declared in m, mm and feet);
 *  - axes are Y-up: web-ifc outputs (x, z, -y) of the IFC coordinates.
 *
 * Our domain model wants IFC's own axes (Z up) in millimetres, so the inverse is applied here, once:
 *      IFC mm = ( 1000 * x,  -1000 * z,  1000 * y )
 * The map is a pure rotation (determinant +1), so triangle winding is preserved.
 */
import type { ElementMesh } from "@/lib/domain/types";

export const METRES_TO_MM = 1000;

export type Rgba = [number, number, number, number];

/** web-ifc output point (metres, Y-up) -> IFC axes in millimetres. */
export function webIfcToIfcMm(x: number, y: number, z: number): [number, number, number] {
  return [x * METRES_TO_MM, -z * METRES_TO_MM, y * METRES_TO_MM];
}

/** Floats per vertex in web-ifc vertex buffers: x, y, z, nx, ny, nz. */
const WEB_IFC_VERTEX_STRIDE = 6;

/**
 * Collects the several "placed geometries" web-ifc streams for one element
 * (e.g. a window = frame + glass) into a single mesh in IFC millimetres.
 */
export class ElementGeometryBuilder {
  private positionChunks: Float32Array[] = [];
  private indexChunks: Uint32Array[] = [];
  private vertexCount = 0;
  private trianglesByColor = new Map<string, { triangles: number; color: Rgba }>();

  /**
   * @param vertexData web-ifc vertex buffer (6 floats per vertex). COPIED, because it is a view on WASM memory.
   * @param indexData  triangle indices into that vertex buffer
   * @param matrix     column-major 4x4 placement matrix (web-ifc `flatTransformation`)
   */
  addPlacedGeometry(vertexData: ArrayLike<number>, indexData: ArrayLike<number>, matrix: ArrayLike<number>, color: Rgba): void {
    const vertices = Math.floor(vertexData.length / WEB_IFC_VERTEX_STRIDE);
    const triangles = Math.floor(indexData.length / 3);
    if (vertices === 0 || triangles === 0) return;

    const positions = new Float32Array(vertices * 3);
    for (let v = 0; v < vertices; v++) {
      const x = vertexData[v * WEB_IFC_VERTEX_STRIDE];
      const y = vertexData[v * WEB_IFC_VERTEX_STRIDE + 1];
      const z = vertexData[v * WEB_IFC_VERTEX_STRIDE + 2];
      // Placement in double precision (JS numbers), then convert axes/units, then store as float32.
      const px = matrix[0] * x + matrix[4] * y + matrix[8] * z + matrix[12];
      const py = matrix[1] * x + matrix[5] * y + matrix[9] * z + matrix[13];
      const pz = matrix[2] * x + matrix[6] * y + matrix[10] * z + matrix[14];
      const [ix, iy, iz] = webIfcToIfcMm(px, py, pz);
      positions[v * 3] = ix;
      positions[v * 3 + 1] = iy;
      positions[v * 3 + 2] = iz;
    }

    const indices = new Uint32Array(triangles * 3);
    for (let i = 0; i < indices.length; i++) indices[i] = indexData[i] + this.vertexCount;

    this.positionChunks.push(positions);
    this.indexChunks.push(indices);
    this.vertexCount += vertices;

    const key = color.join(",");
    const entry = this.trianglesByColor.get(key);
    if (entry) entry.triangles += triangles;
    else this.trianglesByColor.set(key, { triangles, color });
  }

  /** The merged mesh, or null if the element had no triangles. */
  build(): Pick<ElementMesh, "positions" | "indices" | "color"> | null {
    if (this.vertexCount === 0) return null;
    const positions = new Float32Array(this.vertexCount * 3);
    let offset = 0;
    for (const chunk of this.positionChunks) {
      positions.set(chunk, offset);
      offset += chunk.length;
    }
    const indices = new Uint32Array(this.indexChunks.reduce((sum, c) => sum + c.length, 0));
    offset = 0;
    for (const chunk of this.indexChunks) {
      indices.set(chunk, offset);
      offset += chunk.length;
    }
    // Dominant colour = the one covering most triangles (a window's glass beats its thin frame only if bigger; good enough for display).
    let best: { triangles: number; color: Rgba } | null = null;
    for (const entry of this.trianglesByColor.values()) if (!best || entry.triangles > best.triangles) best = entry;
    return { positions, indices, color: best ? best.color : [0.7, 0.7, 0.7, 1] };
  }
}

export interface Bounds {
  min: [number, number, number];
  max: [number, number, number];
}

/** Axis-aligned bounds of a set of meshes (mm, IFC axes). Null for an empty set. */
export function computeBounds(meshes: readonly Pick<ElementMesh, "positions">[]): Bounds | null {
  const min: [number, number, number] = [Infinity, Infinity, Infinity];
  const max: [number, number, number] = [-Infinity, -Infinity, -Infinity];
  let any = false;
  for (const mesh of meshes) {
    const p = mesh.positions;
    for (let i = 0; i < p.length; i += 3) {
      any = true;
      for (let axis = 0; axis < 3; axis++) {
        const value = p[i + axis];
        if (value < min[axis]) min[axis] = value;
        if (value > max[axis]) max[axis] = value;
      }
    }
  }
  return any ? { min, max } : null;
}
