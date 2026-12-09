/**
 * Rule 6: maximum building height (whole building).
 *
 * Height, in order of preference:
 *   1. the height typed into Project details                                  (valueSource "user")
 *   2. top of the building fabric minus the ground-floor level, from geometry  (valueSource "geometry"), if allowed
 * The geometry figure includes parapets, stair cabins and lift machine rooms, which the regulation may leave out of building
 * height, so it errs towards flagging. The limit is the lower of the rule's maximum and any extra limit typed into Project
 * details (e.g. from an AAI height NOC).
 */
import { EMPTY_PROJECT } from "@/lib/domain/project";
import { computeBuildingFigures } from "../building-figures";
import { formatMm, isAbove } from "../format";
import { booleanParam, numberParam } from "../params";
import type { RuleEvaluator, RuleOutcome } from "../types";
import { buildingSubject, emptyOutcome } from "./whole-building";

export const evaluateBuildingHeightMax: RuleEvaluator = (model, params, project = EMPTY_PROJECT): RuleOutcome => {
  const maxHeightMm = numberParam(params, "maxHeightMm", { min: 0 });
  const allowGeometryFallback = booleanParam(params, "allowGeometryFallback");
  const subject = buildingSubject(model);
  const outcome = emptyOutcome();

  let height: number;
  let source: "user" | "geometry";
  let basis: string;
  if (project.declaredHeightMm !== null) {
    [height, source, basis] = [project.declaredHeightMm, "user", "the building height entered under Project details"];
  } else {
    const figures = computeBuildingFigures(model);
    if (!allowGeometryFallback || figures.heightMm === null) {
      outcome.skipped.push({
        elementId: subject.id,
        elementName: subject.name,
        needsProjectDetails: true, // entering the building height always lets the rule run
        reason: !allowGeometryFallback
          ? "No building height was entered under Project details, and estimating it from the 3D model is switched off."
          : "No building height was entered under Project details, and the 3D model does not show where ground level is (no storey elevations, or no walls or rooms on the ground storey).",
      });
      return outcome;
    }
    height = figures.heightMm;
    source = "geometry";
    basis = `measured in the 3D model from the bottom of the walls on "${figures.groundStorey!.name}" to the highest point of the building (it includes parapets and roof structures, which the regulation may exclude)`;
    outcome.fallbackElementIds.push(subject.id);
  }

  const extraLimit = project.heightLimitMm;
  const required = extraLimit !== null && extraLimit < maxHeightMm ? extraLimit : maxHeightMm;
  const governs = required === maxHeightMm ? "the rule's maximum" : "the height limit entered under Project details";

  outcome.checkedElementIds.push(subject.id);
  if (isAbove(height, required)) {
    outcome.findings.push({
      elementId: subject.id,
      ifcGlobalId: subject.ifcGlobalId,
      elementName: subject.name,
      measured: height,
      required,
      unit: "mm",
      comparison: "max",
      valueSource: source,
      message: `The building is ${formatMm(height)} tall, above the limit of ${formatMm(required)} (${governs}). Source: ${basis}.`,
    });
  }
  return outcome;
};
