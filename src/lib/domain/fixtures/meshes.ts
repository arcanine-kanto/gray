/**
 * Draws a MOCK building: one box per element, taken from the element's bounding box.
 * Lets the demo "non-compliant house" appear in the 3D viewer although there is no IFC file behind it.
 * Same conventions as parsed meshes: millimetres, IFC axes (Z up). Space volumes are returned separately, like the real parser does.
 */
import type { BuildingModel, ElementBase, ElementMesh } from "../types";

type Color = ElementMesh["color"];

const COLORS: Record<string, Color> = {
  IfcWall: [0.82, 0.82, 0.8, 1],
  IfcDoor: [0.55, 0.35, 0.2, 1],
  IfcWindow: [0.6, 0.8, 0.95, 0.5],
  IfcStairFlight: [0.8, 0.7, 0.5, 1],
  IfcSpace: [0.5, 0.7, 1, 0.3],
};

/** 8 corners, 12 triangles (2 per face). `DoubleSide` rendering means winding direction does not matter. */
export function boxMesh(element: ElementBase): ElementMesh | null {
  if (!element.bbox) return null;
  const { min, max } = element.bbox;
  const positions = new Float32Array([
    min.x, min.y, min.z, max.x, min.y, min.z, max.x, max.y, min.z, min.x, max.y, min.z, // bottom 0-3
    min.x, min.y, max.z, max.x, min.y, max.z, max.x, max.y, max.z, min.x, max.y, max.z, // top 4-7
  ]);
  const indices = new Uint32Array([
    0, 2, 1, 0, 3, 2, // bottom
    4, 5, 6, 4, 6, 7, // top
    0, 1, 5, 0, 5, 4, // front (min y)
    1, 2, 6, 1, 6, 5, // right (max x)
    2, 3, 7, 2, 7, 6, // back (max y)
    3, 0, 4, 3, 4, 7, // left (min x)
  ]);
  return { elementId: element.id, expressId: element.expressId, ifcType: element.ifcType, positions, indices, color: COLORS[element.ifcType] ?? [0.7, 0.7, 0.7, 1] };
}

export function fixtureMeshes(model: BuildingModel): { meshes: ElementMesh[]; spaceMeshes: ElementMesh[] } {
  const compact = (elements: ElementBase[]) => elements.map(boxMesh).filter((m): m is ElementMesh => m !== null);
  return {
    meshes: compact([...model.walls, ...model.doors, ...model.windows, ...model.stairFlights]),
    spaceMeshes: compact(model.spaces),
  };
}
