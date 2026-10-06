/**
 * Rule 5: window-to-floor area ratio, per habitable room.
 *
 * Rooms are classified exactly as in the habitable-room-area rule (shared keyword logic).
 *
 * FLOOR AREA:  IFC NetFloorArea, else the floor area measured from the room's 3D volume (if allowed).
 * WINDOWS OF THE ROOM, in order of preference:
 *   1. the windows linked to the room by IFC space boundaries (precise), if the file links any;
 *   2. otherwise the windows found BY POSITION (same storey, overlapping the room's height, within `proximityMm` of its outline), if allowed.
 *      Tested on a real file: this never misses a window the IFC links, but it can include a neighbouring room's window, so it is an UPPER
 *      BOUND on the glazing and can only make a room look better than it is. The message and a note say so.
 * WINDOW AREA: declared OverallWidth x OverallHeight, else width x height measured from the window's mesh (if allowed).
 * A room with no window at all gets ratio 0: it fails, with the evidence stated.
 */
import type { Window } from "@/lib/domain/types";
import { formatArea, isBelow } from "../format";
import { booleanParam, numberParam, wordListParam } from "../params";
import type { RuleEvaluator, RuleOutcome, RuleParams, ValueSource } from "../types";
import { classifyRoom } from "./room-classification";
import { windowsNearSpace } from "./spatial";

export interface WindowRatioParams {
  minRatio: number;
  proximityMm: number;
  habitableKeywords: string[];
  excludeKeywords: string[];
  allowGeometryFallback: boolean;
}

export function parseWindowRatioParams(params: RuleParams): WindowRatioParams {
  return {
    minRatio: numberParam(params, "minRatio", { min: 0, max: 1 }),
    proximityMm: numberParam(params, "proximityMm", { min: 0, max: 2000 }),
    habitableKeywords: wordListParam(params, "habitableKeywords"),
    excludeKeywords: wordListParam(params, "excludeKeywords"),
    allowGeometryFallback: booleanParam(params, "allowGeometryFallback"),
  };
}

const positive = (value: number | null): number | null => (value !== null && value > 0 ? value : null);

/** Glazing area of one window, and where the number came from. Null if it cannot be determined. */
function windowArea(window: Window, allowGeometry: boolean): { area: number; source: ValueSource } | null {
  const width = positive(window.declaredWidthMm);
  const height = positive(window.declaredHeightMm);
  if (width !== null && height !== null) return { area: width * height, source: "ifc" };
  const dims = window.geometryDims;
  if (allowGeometry && dims && dims.widthMm > 0 && dims.heightMm > 0) return { area: dims.widthMm * dims.heightMm, source: "geometry" };
  return null;
}

const percent = (ratio: number): string => `${(ratio * 100).toFixed(1)}%`;

export const evaluateWindowFloorAreaRatio: RuleEvaluator = (model, rawParams): RuleOutcome => {
  const params = parseWindowRatioParams(rawParams);
  const outcome: RuleOutcome = { checkedElementIds: [], fallbackElementIds: [], notApplicableElementIds: [], findings: [], skipped: [], notes: [] };
  const windowsById = new Map(model.windows.map((w) => [w.id, w]));

  for (const space of model.spaces) {
    const note = (message: string) => outcome.notes.push({ elementId: space.id, elementName: space.name, message });
    const room = classifyRoom(space.classificationText, params.habitableKeywords, params.excludeKeywords);
    if (room.kind === "unnamed") {
      outcome.skipped.push({ elementId: space.id, elementName: space.name, reason: "The room has no name, so it cannot be classified as habitable or not." });
      continue;
    }
    if (room.kind !== "habitable") {
      outcome.notApplicableElementIds.push(space.id);
      continue;
    }

    // floor area
    const declaredArea = positive(space.declaredNetFloorAreaMm2);
    const measuredArea = params.allowGeometryFallback ? positive(space.geometryDims?.footprintAreaMm2 ?? null) : null;
    const floor = declaredArea !== null ? { area: declaredArea, source: "ifc" as const } : measuredArea !== null ? { area: measuredArea, source: "geometry" as const } : null;
    if (!floor) {
      outcome.skipped.push({ elementId: space.id, elementName: space.name, reason: "The room has no floor area: the IFC file gives no NetFloorArea and no usable 3D floor could be measured." });
      continue;
    }

    // which windows belong to the room
    let windows: Window[];
    let linkedBy: "ifc" | "position";
    const linked = (space.boundaryWindowIds ?? []).map((id) => windowsById.get(id)).filter((w): w is Window => w !== undefined);
    if (linked.length > 0) {
      windows = linked;
      linkedBy = "ifc";
    } else if (params.allowGeometryFallback) {
      windows = windowsNearSpace(space, model.windows, params.proximityMm);
      linkedBy = "position";
    } else {
      outcome.skipped.push({ elementId: space.id, elementName: space.name, reason: "The IFC file links no windows to this room, and the position-based fallback is switched off." });
      continue;
    }

    // window areas
    let total = 0;
    let usedGeometryForWindows = false;
    let unsized = 0;
    for (const window of windows) {
      const size = windowArea(window, params.allowGeometryFallback);
      if (!size) {
        unsized++;
        continue;
      }
      total += size.area;
      if (size.source === "geometry") usedGeometryForWindows = true;
    }
    if (unsized > 0) note(`${unsized} window(s) near this room have no usable size and were not counted.`);
    if (linkedBy === "position") {
      note(
        windows.length === 0
          ? `No windows were found within ${params.proximityMm} mm of this room, and the IFC file links none to it.`
          : `The IFC file links no windows to this room, so ${windows.length} window(s) were found by position (within ${params.proximityMm} mm). This is an upper bound: a neighbouring room's window may be included.`,
      );
    }

    const ratio = total / floor.area;
    const estimated = floor.source === "geometry" || linkedBy === "position" || usedGeometryForWindows;
    outcome.checkedElementIds.push(space.id);
    if (estimated) outcome.fallbackElementIds.push(space.id);
    if (!isBelow(ratio, params.minRatio)) continue;

    const windowText =
      linkedBy === "ifc"
        ? `${windows.length} window(s) linked by the IFC space boundaries`
        : windows.length === 0
          ? "no windows found near the room"
          : `${windows.length} window(s) found by position (the IFC file links none; an upper bound)`;
    outcome.findings.push({
      elementId: space.id,
      ifcGlobalId: space.ifcGlobalId,
      elementName: space.name,
      measured: ratio,
      required: params.minRatio,
      unit: "ratio",
      comparison: "min",
      valueSource: estimated ? "geometry" : "ifc",
      message:
        `Room "${space.classificationText}" (habitable: its name contains "${room.keyword}") has window area of ${formatArea(total)}, which is ${percent(ratio)} of its ${formatArea(floor.area)} floor area, ` +
        `below the required minimum of ${percent(params.minRatio)}. Floor area: ${floor.source === "ifc" ? "IFC NetFloorArea" : "measured from the 3D volume"}. Windows: ${windowText}.`,
    });
  }
  return outcome;
};
