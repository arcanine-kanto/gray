/**
 * Rule 8: maximum ground coverage (built footprint / plot area), whole building.
 *
 * The footprint is the floor area of the ground storey (see building-figures.ts). Upper-floor projections beyond it are not
 * counted. Whether UDCPR sets a percentage limit for this case at all is an open question (docs/TODO-VERIFY.md): if it does
 * not, this rule is to be removed, not kept with an invented value.
 */
import { EMPTY_PROJECT } from "@/lib/domain/project";
import { computeBuildingFigures } from "../building-figures";
import { formatArea, isAbove } from "../format";
import { numberParam } from "../params";
import type { RuleEvaluator, RuleOutcome } from "../types";
import { areaBasis, buildingSubject, emptyOutcome } from "./whole-building";

export const evaluateGroundCoverageMax: RuleEvaluator = (model, params, project = EMPTY_PROJECT): RuleOutcome => {
  const maxCoverageRatio = numberParam(params, "maxCoverageRatio", { min: 0, max: 1 });
  const subject = buildingSubject(model);
  const outcome = emptyOutcome();
  const skip = (reason: string, needsProjectDetails = false) => {
    outcome.skipped.push({ elementId: subject.id, elementName: subject.name, reason, needsProjectDetails });
    return outcome;
  };

  if (project.plotAreaMm2 === null) return skip("Enter the plot area under Project details to check ground coverage.", true);
  const figures = computeBuildingFigures(model);
  if (figures.areaMethod === "none" || figures.footprintMm2 === null) {
    return skip("The ground storey's floor area cannot be measured (no storey elevations to find the ground storey, or no floor slabs or rooms).");
  }

  const coverage = figures.footprintMm2 / project.plotAreaMm2;
  outcome.checkedElementIds.push(subject.id);
  outcome.fallbackElementIds.push(subject.id);
  if (isAbove(coverage, maxCoverageRatio)) {
    outcome.findings.push({
      elementId: subject.id,
      ifcGlobalId: subject.ifcGlobalId,
      elementName: subject.name,
      measured: coverage,
      required: maxCoverageRatio,
      unit: "ratio",
      comparison: "max",
      valueSource: "geometry",
      message: `The ground storey "${figures.groundStorey!.name}" covers ${formatArea(figures.footprintMm2)} of a ${formatArea(project.plotAreaMm2)} plot (${(coverage * 100).toFixed(1)}%), above the maximum of ${(maxCoverageRatio * 100).toFixed(1)}%. Source: ${areaBasis(figures.areaMethod)}.`,
    });
  }
  return outcome;
};
