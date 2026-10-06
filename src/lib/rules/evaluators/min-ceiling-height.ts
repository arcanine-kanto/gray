/**
 * Rule 3: minimum ceiling / room clear height.
 *
 * Applies to every room except those whose name contains an EXCLUDE keyword (roof volumes, shafts, lifts...).
 * Height source, in order of preference (the first that exists wins):
 *   1. IFC quantity FinishCeilingHeight   floor finish to ceiling finish: the closest thing to a clear height   (valueSource "ifc")
 *   2. IFC quantity Height                the room's GROSS height, can overstate the clear height               (valueSource "ifc")
 *   3. height of the room's 3D volume     if allowed                                                             (valueSource "geometry")
 *   4. storey-to-storey elevation         if allowed. GROSS: includes the floor slab, so it overstates           (valueSource "geometry")
 * A pass from source 2, 3 or 4 is weaker evidence than one from source 1; the message says which source was used.
 * If none exists the room is SKIPPED with a reason.
 */
import type { BuildingModel, Space } from "@/lib/domain/types";
import { formatMm, isBelow } from "../format";
import { booleanParam, numberParam, wordListParam } from "../params";
import type { RuleEvaluator, RuleOutcome, RuleParams, ValueSource } from "../types";

export interface CeilingHeightParams {
  minHeightMm: number;
  excludeKeywords: string[];
  allowGeometryFallback: boolean;
  allowStoreyFallback: boolean;
}

export function parseCeilingHeightParams(params: RuleParams): CeilingHeightParams {
  return {
    minHeightMm: numberParam(params, "minHeightMm", { min: 0 }),
    excludeKeywords: wordListParam(params, "excludeKeywords"),
    allowGeometryFallback: booleanParam(params, "allowGeometryFallback"),
    allowStoreyFallback: booleanParam(params, "allowStoreyFallback"),
  };
}

const positive = (value: number | null): number | null => (value !== null && value > 0 ? value : null);

/** Elevation difference between this room's storey and the next one above. Null if either elevation is unknown or there is no storey above. */
function storeyToStoreyHeight(model: BuildingModel, space: Space): number | null {
  const own = model.storeys.find((s) => s.id === space.storeyId);
  if (!own || own.elevationMm === null) return null;
  const above = model.storeys
    .filter((s) => s.elevationMm !== null && s.elevationMm > own.elevationMm!)
    .sort((a, b) => a.elevationMm! - b.elevationMm!)[0];
  return above ? above.elevationMm! - own.elevationMm : null;
}

export const evaluateMinCeilingHeight: RuleEvaluator = (model, rawParams): RuleOutcome => {
  const params = parseCeilingHeightParams(rawParams);
  const outcome: RuleOutcome = { checkedElementIds: [], fallbackElementIds: [], notApplicableElementIds: [], findings: [], skipped: [], notes: [] };

  for (const space of model.spaces) {
    const label = space.classificationText.trim().toLowerCase();
    if (params.excludeKeywords.some((keyword) => label.includes(keyword))) {
      outcome.notApplicableElementIds.push(space.id);
      continue;
    }

    const candidates: { height: number | null; source: ValueSource; basis: string; allowed: boolean }[] = [
      { height: positive(space.declaredFinishCeilingHeightMm), source: "ifc", basis: "IFC FinishCeilingHeight quantity", allowed: true },
      { height: positive(space.declaredHeightMm), source: "ifc", basis: "IFC Height quantity (gross room height: it may overstate the clear height)", allowed: true },
      { height: positive(space.geometryDims?.heightMm ?? null), source: "geometry", basis: "height of the room's 3D volume, because the IFC file gives no room height", allowed: params.allowGeometryFallback },
      { height: positive(storeyToStoreyHeight(model, space)), source: "geometry", basis: "storey-to-storey height (gross: it includes the floor slab and overstates the clear height), because the IFC file and the 3D model give no room height", allowed: params.allowStoreyFallback },
    ];
    const chosen = candidates.find((candidate) => candidate.allowed && candidate.height !== null);
    if (!chosen) {
      outcome.skipped.push({
        elementId: space.id,
        elementName: space.name,
        reason: "The IFC file gives no room height, and no allowed fallback (3D volume, storey elevations) could provide one.",
      });
      continue;
    }

    const height = chosen.height!;
    outcome.checkedElementIds.push(space.id);
    if (chosen.source === "geometry") outcome.fallbackElementIds.push(space.id);
    if (!isBelow(height, params.minHeightMm)) continue;
    outcome.findings.push({
      elementId: space.id,
      ifcGlobalId: space.ifcGlobalId,
      elementName: space.name,
      measured: height,
      required: params.minHeightMm,
      unit: "mm",
      comparison: "min",
      valueSource: chosen.source,
      message: `Room "${space.classificationText || space.name}" has a height of ${formatMm(height)}, below the required minimum of ${formatMm(params.minHeightMm)}. Source: ${chosen.basis}.`,
    });
  }
  return outcome;
};
