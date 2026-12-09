/**
 * Rule 7: maximum FSI (floor space index: built-up area / plot area), whole building.
 *
 * The PERMISSIBLE FSI is typed into Project details, not computed: under UDCPR it depends on road width, zone, premium FSI,
 * TDR and ancillary FSI, and a wrong calculation would be worse than asking (docs/PHASE-9-PLAN.md, D1).
 * The ACHIEVED FSI uses the built-up area measured from the model (see building-figures.ts), before the exclusions the regulation
 * allows, so with floor slabs it errs towards flagging. Basements are left out unless `includeBasements` is on.
 */
import { EMPTY_PROJECT } from "@/lib/domain/project";
import { builtUpArea, computeBuildingFigures } from "../building-figures";
import { formatArea, isAbove } from "../format";
import { booleanParam } from "../params";
import type { RuleEvaluator, RuleOutcome } from "../types";
import { areaBasis, buildingSubject, emptyOutcome, joinWords, missingFields } from "./whole-building";

export const evaluateFsiMax: RuleEvaluator = (model, params, project = EMPTY_PROJECT): RuleOutcome => {
  const includeBasements = booleanParam(params, "includeBasements");
  const subject = buildingSubject(model);
  const outcome = emptyOutcome();
  const skip = (reason: string, needsProjectDetails = false) => {
    outcome.skipped.push({ elementId: subject.id, elementName: subject.name, reason, needsProjectDetails });
    return outcome;
  };

  const missing = missingFields({ "the plot area": project.plotAreaMm2, "the permissible FSI": project.permissibleFsi });
  if (missing.length > 0) return skip(`Enter ${joinWords(missing)} under Project details to check FSI.`, true);

  const figures = computeBuildingFigures(model);
  if (figures.areaMethod === "none") return skip("The model has neither typed floor slabs nor rooms, so its built-up area cannot be measured.");

  const area = builtUpArea(figures, includeBasements);
  const plot = project.plotAreaMm2!;
  const fsi = area / plot;
  const permissible = project.permissibleFsi!;

  outcome.checkedElementIds.push(subject.id);
  outcome.fallbackElementIds.push(subject.id); // built-up area is always an estimate from the model
  const basements = figures.storeyAreas.filter((a) => a.belowGround && a.areaMm2 > 0);
  if (!includeBasements && basements.length > 0) {
    outcome.notes.push({
      elementId: subject.id,
      elementName: subject.name,
      message: `Left out of FSI as basements: ${basements.map((a) => `${a.storeyName} (${formatArea(a.areaMm2)})`).join(", ")}.`,
    });
  }
  if (isAbove(fsi, permissible)) {
    outcome.findings.push({
      elementId: subject.id,
      ifcGlobalId: subject.ifcGlobalId,
      elementName: subject.name,
      measured: fsi,
      required: permissible,
      unit: "factor",
      comparison: "max",
      valueSource: "geometry",
      message: `A built-up area of ${formatArea(area)} on a plot of ${formatArea(plot)} gives an FSI of ${fsi.toFixed(2)}, above the permissible ${permissible.toFixed(2)} entered under Project details. Source: ${areaBasis(figures.areaMethod)}.`,
    });
  }
  return outcome;
};
