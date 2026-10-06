/**
 * Rule 4: stair riser height (a maximum) and tread depth (a minimum), checked separately for each stair flight.
 *
 * RISER sources:
 *   1. IFC RiserHeight, if it is consistent with the model's geometry (total rise / number of risers).
 *   2. Geometry: total rise / number of risers (an ESTIMATE: the flight's bounding box also includes the slab under it, so it slightly overstates).
 * DATA-QUALITY CROSS-CHECK: if the declared RiserHeight and the geometry disagree by more than `maxDeclaredToGeometryRatio`, the declared
 * value is NOT trusted and geometry is used instead, with a note. This matters on real data: one exporter wrote feet-converted numbers into a
 * metre file (636 mm declared for a ~190 mm riser), which would flag every stair.
 * If the disagreement is by about 3.28 (feet per metre), the same unit error probably affects TreadLength, so the declared tread is not trusted either.
 *
 * TREAD: IFC TreadLength only. There is no reliable way to measure a tread from a flight's bounding box, so a missing or distrusted
 * tread is reported in a note ("not checked") and the riser is still checked. A flight with nothing checkable is SKIPPED with a reason.
 */
import type { StairFlight } from "@/lib/domain/types";
import { formatMm, isAbove, isBelow } from "../format";
import { booleanParam, numberParam } from "../params";
import type { Finding, RuleEvaluator, RuleOutcome, RuleParams, ValueSource } from "../types";

export interface StairParams {
  maxRiserHeightMm: number;
  minTreadDepthMm: number;
  maxDeclaredToGeometryRatio: number;
  allowGeometryFallback: boolean;
}

export function parseStairParams(params: RuleParams): StairParams {
  return {
    maxRiserHeightMm: numberParam(params, "maxRiserHeightMm", { min: 0 }),
    minTreadDepthMm: numberParam(params, "minTreadDepthMm", { min: 0 }),
    maxDeclaredToGeometryRatio: numberParam(params, "maxDeclaredToGeometryRatio", { min: 1.05, max: 20 }),
    allowGeometryFallback: booleanParam(params, "allowGeometryFallback"),
  };
}

const FEET_PER_METRE = 3.28084;
const positive = (value: number | null): number | null => (value !== null && value > 0 ? value : null);

/** True if `ratio` (or its inverse) is within 10% of the feet-per-metre factor. */
const looksLikeFeetMetreMixUp = (ratio: number): boolean => Math.abs(Math.max(ratio, 1 / ratio) - FEET_PER_METRE) / FEET_PER_METRE < 0.1;

function geometryRiser(flight: StairFlight): number | null {
  const risers = flight.riserCount;
  return risers !== null && risers > 0 && flight.geometryDims ? positive(flight.geometryDims.heightMm / risers) : null;
}

export const evaluateStairRiserTread: RuleEvaluator = (model, rawParams): RuleOutcome => {
  const params = parseStairParams(rawParams);
  const outcome: RuleOutcome = { checkedElementIds: [], fallbackElementIds: [], notApplicableElementIds: [], findings: [], skipped: [], notes: [] };

  for (const flight of model.stairFlights) {
    const note = (message: string) => outcome.notes.push({ elementId: flight.id, elementName: flight.name, message });
    const finding = (f: Omit<Finding, "elementId" | "ifcGlobalId" | "elementName" | "unit">): Finding => ({
      elementId: flight.id,
      ifcGlobalId: flight.ifcGlobalId,
      elementName: flight.name,
      unit: "mm",
      ...f,
    });

    // ---- riser ----
    const declaredRiser = positive(flight.declaredRiserHeightMm);
    const measuredRiser = params.allowGeometryFallback ? geometryRiser(flight) : null;
    let riser: { value: number; source: ValueSource; basis: string } | null = null;
    let tooSuspiciousForTread = false;

    if (declaredRiser !== null && measuredRiser !== null) {
      const ratio = declaredRiser / measuredRiser;
      if (Math.max(ratio, 1 / ratio) > params.maxDeclaredToGeometryRatio) {
        riser = { value: measuredRiser, source: "geometry", basis: `estimated from the 3D model (total rise divided by ${flight.riserCount} risers), because the declared RiserHeight of ${formatMm(declaredRiser)} contradicts the model` };
        note(`The IFC RiserHeight (${formatMm(declaredRiser)}) disagrees with the model's geometry (about ${formatMm(measuredRiser)} per riser) by a factor of ${Math.max(ratio, 1 / ratio).toFixed(2)}, so the declared value was not trusted.`);
        if (looksLikeFeetMetreMixUp(ratio)) {
          tooSuspiciousForTread = true;
          note("That factor is close to 3.28 (feet per metre): the exporter probably wrote feet-converted numbers, so the declared TreadLength was not trusted either.");
        }
      } else {
        riser = { value: declaredRiser, source: "ifc", basis: "IFC RiserHeight" };
      }
    } else if (declaredRiser !== null) {
      riser = { value: declaredRiser, source: "ifc", basis: "IFC RiserHeight (not cross-checked: the flight has no usable geometry or riser count)" };
    } else if (measuredRiser !== null) {
      riser = { value: measuredRiser, source: "geometry", basis: `estimated from the 3D model (total rise divided by ${flight.riserCount} risers), because the IFC file has no RiserHeight` };
    }

    // ---- tread ----
    const declaredTread = positive(flight.declaredTreadLengthMm);
    let tread: { value: number } | null = null;
    if (declaredTread !== null && !tooSuspiciousForTread) tread = { value: declaredTread };
    else if (declaredTread === null) note("The IFC file gives no TreadLength, and a tread cannot be measured reliably from the 3D model, so the tread depth was not checked.");

    if (riser === null && tread === null) {
      outcome.skipped.push({ elementId: flight.id, elementName: flight.name, reason: "Neither a usable riser height nor a tread length is available for this flight." });
      continue;
    }
    if (riser === null) note("No riser height could be determined, so the riser was not checked.");

    outcome.checkedElementIds.push(flight.id);
    if (riser?.source === "geometry") outcome.fallbackElementIds.push(flight.id);

    if (riser && isAbove(riser.value, params.maxRiserHeightMm)) {
      outcome.findings.push(
        finding({
          measured: riser.value,
          required: params.maxRiserHeightMm,
          comparison: "max",
          valueSource: riser.source,
          message: `Stair flight "${flight.name}" has a riser height of ${formatMm(riser.value)}, above the allowed maximum of ${formatMm(params.maxRiserHeightMm)}. Source: ${riser.basis}.`,
        }),
      );
    }
    if (tread && isBelow(tread.value, params.minTreadDepthMm)) {
      outcome.findings.push(
        finding({
          measured: tread.value,
          required: params.minTreadDepthMm,
          comparison: "min",
          valueSource: "ifc",
          message: `Stair flight "${flight.name}" has a tread depth of ${formatMm(tread.value)}, below the required minimum of ${formatMm(params.minTreadDepthMm)}. Source: IFC TreadLength.`,
        }),
      );
    }
  }
  return outcome;
};
