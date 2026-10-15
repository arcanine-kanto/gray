/**
 * Rule 1: door clear width.
 *
 * Width source, in order of preference:
 *   1. the IFC attribute IfcDoor.OverallWidth   (valueSource "ifc")
 *   2. the width measured from the door's 3D mesh (valueSource "geometry"), if allowed
 *   3. neither: the door is SKIPPED with a reason (never treated as a pass or a fail)
 *
 * Honest limitation: OverallWidth is the overall leaf/opening width, NOT the true clear width (frame and leaf thickness
 * reduce it). The optional `clearWidthDeductionMm` lets the user subtract an allowance; it defaults to 0. A width measured
 * from the mesh usually includes frame and trim and so OVERstates the opening; the message says so.
 */
import type { Door } from "@/lib/domain/types";
import { formatMm, isBelow } from "../format";
import { booleanParam, numberParam } from "../params";
import type { Finding, RuleEvaluator, RuleOutcome, RuleParams } from "../types";

export interface DoorWidthParams {
  minWidthMm: number;
  clearWidthDeductionMm: number;
  allowGeometryFallback: boolean;
}

export function parseDoorWidthParams(params: RuleParams): DoorWidthParams {
  return {
    minWidthMm: numberParam(params, "minWidthMm", { min: 0 }),
    clearWidthDeductionMm: numberParam(params, "clearWidthDeductionMm", { min: 0, max: 1000 }),
    allowGeometryFallback: booleanParam(params, "allowGeometryFallback"),
  };
}

/** A declared width of zero or less is an exporter error, not a real door: treat it as absent. */
function declaredWidth(door: Door): number | null {
  return door.declaredWidthMm !== null && door.declaredWidthMm > 0 ? door.declaredWidthMm : null;
}

export const evaluateDoorClearWidth: RuleEvaluator = (model, rawParams): RuleOutcome => {
  const params = parseDoorWidthParams(rawParams);
  const outcome: RuleOutcome = { checkedElementIds: [], fallbackElementIds: [], notApplicableElementIds: [], findings: [], skipped: [], notes: [] };

  for (const door of model.doors) {
    const declared = declaredWidth(door);
    const measuredFromGeometry = door.geometryDims?.widthMm ?? null;

    let rawWidth: number;
    let source: "ifc" | "geometry";
    if (declared !== null) {
      rawWidth = declared;
      source = "ifc";
    } else if (params.allowGeometryFallback && measuredFromGeometry !== null) {
      rawWidth = measuredFromGeometry;
      source = "geometry";
    } else {
      outcome.skipped.push({
        elementId: door.id,
        elementName: door.name,
        reason:
          measuredFromGeometry === null
            ? "The IFC file gives no OverallWidth and the door has no 3D geometry to measure."
            : "The IFC file gives no OverallWidth, and this rule's geometry fallback is switched off.",
      });
      continue;
    }

    const clearWidth = rawWidth - params.clearWidthDeductionMm;
    outcome.checkedElementIds.push(door.id);
    if (source === "geometry") outcome.fallbackElementIds.push(door.id);
    if (!isBelow(clearWidth, params.minWidthMm)) continue;

    const deduction = params.clearWidthDeductionMm > 0 ? ` minus a ${formatMm(params.clearWidthDeductionMm)} frame allowance` : "";
    const sourceText =
      source === "ifc"
        ? `Source: IFC OverallWidth of ${formatMm(rawWidth)}${deduction}.`
        : `Source: estimated from the 3D model because the IFC file has no OverallWidth${deduction}. The estimate usually includes frame and trim, so the true opening is likely narrower still.`;
    const finding: Finding = {
      elementId: door.id,
      ifcGlobalId: door.ifcGlobalId,
      elementName: door.name,
      measured: clearWidth,
      required: params.minWidthMm,
      unit: "mm",
      comparison: "min",
      valueSource: source,
      message: `Door "${door.name}" has a clear width of ${formatMm(clearWidth)}, below the required minimum of ${formatMm(params.minWidthMm)}. ${sourceText}`,
    };
    outcome.findings.push(finding);
  }
  return outcome;
};
