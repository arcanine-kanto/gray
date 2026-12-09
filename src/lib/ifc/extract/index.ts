/**
 * Builds the normalized BuildingModel (plain objects, mm) from an open IFC model, plus a report of what was missing.
 * Reads IFC only through `IfcReader`, so the same code runs on real files and on mock objects in tests.
 */
import { IFCPROJECT, IFCRELSPACEBOUNDARY, IFCSTAIR } from "web-ifc";
import type { BuildingModel, ElementMesh, ExtractionReport } from "@/lib/domain/types";
import { asString } from "../ifc-values";
import { buildPropertyIndex } from "../properties";
import type { IfcReader } from "../reader";
import { readProjectUnits } from "../units";
import { extractDoors, extractSlabs, extractStairFlights, extractStoreys, extractWalls, extractWindows } from "./building";
import { createStoreyLookup, FieldTracker, type ExtractContext } from "./context";
import { extractBuildingInfo, extractSiteDeclared, storeyElementBounds } from "./site";
import { extractSpaces } from "./spaces";

export interface ExtractInput {
  reader: IfcReader;
  fileName: string;
  schema: string;
  /** Drawable meshes plus space meshes. Used only for the geometry fallback values (bounds, sizes). */
  meshes: readonly ElementMesh[];
}

export function extractBuildingModel(input: ExtractInput): { building: BuildingModel; report: ExtractionReport } {
  const { reader } = input;
  const units = readProjectUnits(reader);
  const ctx: ExtractContext = {
    reader,
    props: buildPropertyIndex(reader, units),
    units,
    meshes: new Map(input.meshes.map((m) => [m.elementId, m])),
    storeyOf: createStoreyLookup(reader),
    track: new FieldTracker(),
  };

  const projectId = reader.idsOfType(IFCPROJECT)[0];
  const projectLine = projectId === undefined ? null : reader.line(projectId);

  const storeys = extractStoreys(ctx);
  const doors = extractDoors(ctx);
  const windows = extractWindows(ctx);
  const spaces = extractSpaces(ctx, windows);
  const stairFlights = extractStairFlights(ctx);
  const walls = extractWalls(ctx);
  const slabs = extractSlabs(ctx);

  const building: BuildingModel = {
    fileName: input.fileName,
    ifcSchema: input.schema,
    projectName: (projectLine && asString(projectLine.Name)) || "(unnamed project)",
    units: { lengthToMm: units.lengthToMm, areaToMm2: units.areaToMm2, lengthAssumed: units.lengthAssumed },
    storeys,
    spaces,
    doors,
    windows,
    stairFlights,
    walls,
    slabs,
    building: extractBuildingInfo(reader),
    buildingBounds: storeyElementBounds(input.meshes, ctx.storeyOf),
    site: extractSiteDeclared(reader, ctx.props),
  };

  const counts: Record<string, number> = {
    IfcBuildingStorey: storeys.length,
    IfcSpace: spaces.length,
    IfcDoor: doors.length,
    IfcWindow: windows.length,
    IfcStairFlight: stairFlights.length,
    IfcWall: walls.length,
    IfcSlab: slabs.length,
  };

  const notes = [...units.notes];
  const stairCount = reader.idsOfType(IFCSTAIR, true).length;
  if (stairFlights.length === 0 && stairCount > 0) {
    notes.push(`The file has ${stairCount} IfcStair but no IfcStairFlight, so stair rules have nothing to measure.`);
  }
  if (spaces.length > 0 && reader.idsOfType(IFCRELSPACEBOUNDARY, true).length === 0) {
    notes.push("The file has spaces but no space boundaries, so windows cannot be linked to rooms from the IFC data.");
  }
  notes.push(...plausibilityNotes(building));

  return { building, report: { counts, missing: ctx.track.toMissing(), notes } };
}

/** Cheap sanity checks that catch unit mistakes and exporter bugs in values that DO exist. */
function plausibilityNotes(building: BuildingModel): string[] {
  const notes: string[] = [];

  const odd = building.doors.filter((d) => d.declaredWidthMm !== null && (d.declaredWidthMm < 300 || d.declaredWidthMm > 5000));
  if (odd.length > 0) {
    notes.push(`${odd.length} of ${building.doors.length} doors declare an OverallWidth outside 300-5000 mm. Check the file's units.`);
  }

  // A flight's geometry height is at least its total rise, so rise / riserCount should be close to RiserHeight (the bounding box
  // also includes the slab under the stair, hence the generous tolerance). A big mismatch means the declared value is wrong.
  const checked = building.stairFlights.filter(
    (f) => f.declaredRiserHeightMm !== null && f.riserCount && f.geometryDims !== null,
  );
  const mismatched = checked.filter((f) => {
    const fromGeometry = f.geometryDims!.heightMm / f.riserCount!;
    return f.declaredRiserHeightMm! > fromGeometry * 1.5 || f.declaredRiserHeightMm! < fromGeometry / 1.5;
  });
  if (mismatched.length > 0) {
    notes.push(
      `${mismatched.length} of ${checked.length} stair flights declare a RiserHeight that disagrees with their geometry by more than 1.5x ` +
        `(e.g. ${Math.round(mismatched[0].declaredRiserHeightMm!)} mm declared vs about ${Math.round(mismatched[0].geometryDims!.heightMm / mismatched[0].riserCount!)} mm from geometry). The declared value is probably wrong.`,
    );
  }
  return notes;
}
