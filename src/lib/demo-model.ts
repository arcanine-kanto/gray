/**
 * The built-in demo: a deliberately non-compliant mock house, packaged in the same shape the IFC loader returns,
 * so the UI has a single code path and a guaranteed failing case with no IFC file at all.
 */
import { nonCompliantModel } from "@/lib/domain/fixtures/models";
import { fixtureMeshes } from "@/lib/domain/fixtures/meshes";
import { computeBounds } from "@/lib/ifc/geometry";
import type { LoadedIfc } from "@/lib/ifc/load-ifc"; // type-only

export const DEMO_NAME = "Demo: non-compliant house";

export function createDemoModel(): LoadedIfc {
  const building = nonCompliantModel();
  const { meshes, spaceMeshes } = fixtureMeshes(building);
  const countsByType: Record<string, number> = {};
  for (const mesh of meshes) countsByType[mesh.ifcType] = (countsByType[mesh.ifcType] ?? 0) + 1;
  return {
    fileName: building.fileName,
    schema: building.ifcSchema,
    meshes,
    spaceMeshes,
    building,
    report: {
      counts: {
        IfcBuildingStorey: building.storeys.length,
        IfcSpace: building.spaces.length,
        IfcDoor: building.doors.length,
        IfcWindow: building.windows.length,
        IfcStairFlight: building.stairFlights.length,
        IfcWall: building.walls.length,
      },
      missing: [],
      notes: ["This is a built-in demo model made from mock data, not read from an IFC file. Its defects are deliberate."],
    },
    bounds: computeBounds(meshes)!,
    stats: { elementCount: meshes.length, triangleCount: meshes.reduce((n, m) => n + m.indices.length / 3, 0), parseMs: 0, geometryMs: 0, extractMs: 0, countsByType },
  };
}
