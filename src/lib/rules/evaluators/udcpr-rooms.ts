import { detectedRoomUse, type RoomUses } from "@/lib/domain/room-use";
import type { BuildingModel, Space } from "@/lib/domain/types";
import { formatValue, isBelow } from "../format";
import { numberParam } from "../params";
import type { RuleEvaluator, RuleOutcome, Unit, ValueSource } from "../types";
import { emptyOutcome } from "./whole-building";

function skip(outcome: RuleOutcome, space: Space, reason: string, needsRoomUse = false) {
  outcome.skipped.push({ elementId: space.id, elementName: space.name, reason, ...(needsRoomUse && { needsRoomUse }) });
}

type SpaceUse = ReturnType<typeof detectedRoomUse>;

function checkMinimum(
  outcome: RuleOutcome,
  space: Space,
  dimension: string,
  measured: number,
  required: number,
  unit: Unit,
  valueSource: ValueSource,
  basis: string,
) {
  if (!isBelow(measured, required)) return;
  outcome.findings.push({
    elementId: space.id,
    ifcGlobalId: space.ifcGlobalId,
    elementName: space.name,
    measured,
    required,
    unit,
    comparison: "min",
    valueSource,
    message: `${dimension} is ${formatValue(measured, unit)}, below the ${formatValue(required, unit)} minimum. ${basis}`,
  });
}

function positive(value: number | null | undefined): value is number {
  return typeof value === "number" && Number.isFinite(value) && value > 0;
}

function minimumRoomHeight(model: BuildingModel, minimum: number, applies: (use: SpaceUse) => boolean, note: string, roomUses?: RoomUses): RuleOutcome {
  const outcome = emptyOutcome();
  for (const space of model.spaces) {
    const use = roomUses?.[space.id] ?? detectedRoomUse(space);
    if (use === "unknown") {
      skip(outcome, space, "Assign the room use in Rooms to determine if this height check applies.", true);
      continue;
    }
    if (!applies(use)) {
      outcome.notApplicableElementIds.push(space.id);
      continue;
    }

    const declared = space.declaredFinishCeilingHeightMm;
    const extent = space.geometryDims?.heightMm;
    if (positive(declared)) {
      outcome.checkedElementIds.push(space.id);
      checkMinimum(outcome, space, "Declared floor-to-ceiling height", declared, minimum, "mm", "ifc",
        `From IFC FinishCeilingHeight. Verify the lowest slab underside on the section.${note}`);
    } else if (positive(extent) && isBelow(extent, minimum)) {
      outcome.checkedElementIds.push(space.id);
      outcome.fallbackElementIds.push(space.id);
      checkMinimum(outcome, space, "Overall room volume height", extent, minimum, "mm", "geometry",
        `The modelled space is already below the limit. Verify floor finish and the lowest slab underside on the section.${note}`);
    } else {
      skip(outcome, space, "Export FinishCeilingHeight or verify the lowest slab underside on the section. The overall space height cannot establish the minimum clearance.");
    }
  }
  return outcome;
}

export const evaluateUdcprKitchenHeight: RuleEvaluator = (model, params, project) =>
  minimumRoomHeight(model, numberParam(params, "minHeightMm", { min: 1 }), (use) => use === "kitchen",
    " The clause excepts the portion occupied by an upper-floor floor trap.", project?.roomUses);

export const evaluateUdcprSanitaryHeight: RuleEvaluator = (model, params, project) =>
  minimumRoomHeight(model, numberParam(params, "minHeightMm", { min: 1 }),
    (use) => use === "bath" || use === "wc" || use === "combined" || use === "ambiguous", "", project?.roomUses);

export const evaluateUdcprSanitarySize: RuleEvaluator = (model, params, project) => {
  const bathWidth = numberParam(params, "bathWidthMm", { min: 1 });
  const bathLength = numberParam(params, "bathLengthMm", { min: bathWidth });
  const wcSide = numberParam(params, "wcSideMm", { min: 1 });
  const combinedWidth = numberParam(params, "combinedWidthMm", { min: 1 });
  const combinedArea = numberParam(params, "combinedAreaMm2", { min: 1 });
  const outcome = emptyOutcome();
  for (const space of model.spaces) {
    const type = project?.roomUses?.[space.id] ?? detectedRoomUse(space);
    if (type === "other" || type === "kitchen") {
      outcome.notApplicableElementIds.push(space.id);
      continue;
    }
    if (type === "unknown" || type === "ambiguous") {
      skip(outcome, space, "Confirm the room use in Rooms to choose the correct size requirement.", true);
      continue;
    }

    const dims = space.geometryDims;
    const length = dims?.widthMm;
    const width = dims?.depthMm;
    const footprint = dims?.footprintAreaMm2;
    // The enclosing box sides are useful only when the floor occupies essentially the whole rectangle.
    if (!positive(length) || !positive(width) || !positive(footprint) || Math.abs(footprint / (length * width) - 1) > 0.01) {
      skip(outcome, space, "The room needs a nearly rectangular IFC space floor to screen its width. Verify clear dimensions on plan.");
      continue;
    }

    outcome.checkedElementIds.push(space.id);
    outcome.fallbackElementIds.push(space.id);
    const basis = "Estimated from the rectangular IFC space footprint. Verify finished dimensions on plan.";
    if (type === "combined") {
      checkMinimum(outcome, space, "Shorter plan side", width, combinedWidth, "mm", "geometry", basis);
      const declared = space.declaredNetFloorAreaMm2;
      if (positive(declared)) {
        checkMinimum(outcome, space, "Net floor area", declared, combinedArea, "mm2", "ifc", "From IFC NetFloorArea.");
      } else {
        checkMinimum(outcome, space, "Floor area", footprint, combinedArea, "mm2", "geometry", basis);
      }
    } else {
      checkMinimum(outcome, space, "Shorter plan side", width, type === "bath" ? bathWidth : wcSide, "mm", "geometry", basis);
      checkMinimum(outcome, space, "Longer plan side", length, type === "bath" ? bathLength : wcSide, "mm", "geometry", basis);
    }
  }
  return outcome;
};
