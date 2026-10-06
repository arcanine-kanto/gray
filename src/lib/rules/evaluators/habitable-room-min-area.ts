/**
 * Rule 2: habitable room minimum area.
 *
 * IFC does not say which rooms are "habitable", so we classify by the room's name (Name + LongName + ObjectType), using two
 * keyword lists from the rule's parameters:
 *   - a room whose name contains an EXCLUDE keyword is not applicable (bathroom, corridor, roof...). Exclusion wins.
 *   - else a room whose name contains a HABITABLE keyword is checked.
 *   - else it is not applicable (we do not know it is a habitable room, so we do not judge it).
 *   - a room with no name at all cannot be classified: SKIPPED (data missing).
 * Keywords are editable data, because room names are free text and differ by language and office.
 *
 * Area source, in order of preference:
 *   1. the IFC quantity NetFloorArea                      (valueSource "ifc")
 *   2. the floor area measured from the room's 3D volume  (valueSource "geometry"), if allowed
 *   3. neither: SKIPPED with a reason
 */
import type { Space } from "@/lib/domain/types";
import { formatArea, isBelow } from "../format";
import { booleanParam, numberParam, wordListParam } from "../params";
import type { RuleEvaluator, RuleOutcome, RuleParams } from "../types";

export interface RoomAreaParams {
  minAreaMm2: number;
  habitableKeywords: string[];
  excludeKeywords: string[];
  allowGeometryFallback: boolean;
}

export function parseRoomAreaParams(params: RuleParams): RoomAreaParams {
  return {
    minAreaMm2: numberParam(params, "minAreaMm2", { min: 0 }),
    habitableKeywords: wordListParam(params, "habitableKeywords"),
    excludeKeywords: wordListParam(params, "excludeKeywords"),
    allowGeometryFallback: booleanParam(params, "allowGeometryFallback"),
  };
}

const firstMatch = (text: string, keywords: readonly string[]): string | null => keywords.find((keyword) => text.includes(keyword)) ?? null;

function declaredArea(space: Space): number | null {
  return space.declaredNetFloorAreaMm2 !== null && space.declaredNetFloorAreaMm2 > 0 ? space.declaredNetFloorAreaMm2 : null;
}

export const evaluateHabitableRoomMinArea: RuleEvaluator = (model, rawParams): RuleOutcome => {
  const params = parseRoomAreaParams(rawParams);
  const outcome: RuleOutcome = { checkedElementIds: [], fallbackElementIds: [], notApplicableElementIds: [], findings: [], skipped: [] };

  for (const space of model.spaces) {
    const text = space.classificationText.trim().toLowerCase();
    if (text === "") {
      outcome.skipped.push({
        elementId: space.id,
        elementName: space.name,
        reason: "The room has no name, so it cannot be classified as habitable or not.",
      });
      continue;
    }
    if (firstMatch(text, params.excludeKeywords) !== null) {
      outcome.notApplicableElementIds.push(space.id);
      continue;
    }
    const habitableKeyword = firstMatch(text, params.habitableKeywords);
    if (habitableKeyword === null) {
      outcome.notApplicableElementIds.push(space.id);
      continue;
    }

    const declared = declaredArea(space);
    const measured = space.geometryDims?.footprintAreaMm2 ?? null;
    let area: number;
    let source: "ifc" | "geometry";
    if (declared !== null) {
      area = declared;
      source = "ifc";
    } else if (params.allowGeometryFallback && measured !== null) {
      area = measured;
      source = "geometry";
    } else {
      outcome.skipped.push({
        elementId: space.id,
        elementName: space.name,
        reason:
          measured === null
            ? "The IFC file gives no NetFloorArea and the room's 3D volume has no flat floor to measure."
            : "The IFC file gives no NetFloorArea, and this rule's geometry fallback is switched off.",
      });
      continue;
    }

    outcome.checkedElementIds.push(space.id);
    if (source === "geometry") outcome.fallbackElementIds.push(space.id);
    if (!isBelow(area, params.minAreaMm2)) continue;

    const sourceText =
      source === "ifc"
        ? "Source: IFC NetFloorArea quantity."
        : "Source: floor area measured from the room's 3D volume, because the IFC file has no NetFloorArea.";
    outcome.findings.push({
      elementId: space.id,
      ifcGlobalId: space.ifcGlobalId,
      elementName: space.name,
      measured: area,
      required: params.minAreaMm2,
      unit: "mm2",
      comparison: "min",
      valueSource: source,
      message: `Room "${space.classificationText}" (habitable: its name contains "${habitableKeyword}") has a floor area of ${formatArea(area)}, below the required minimum of ${formatArea(params.minAreaMm2)}. ${sourceText}`,
    });
  }
  return outcome;
};
