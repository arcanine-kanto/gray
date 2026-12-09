import { formatMm, isBelow } from "../format";
import { numberParam } from "../params";
import type { RuleEvaluator } from "../types";
import { buildingSubject, emptyOutcome } from "./whole-building";

export const evaluateUdcprPlinth: RuleEvaluator = (model, params, project) => {
  const groundMin = numberParam(params, "minAboveGroundMm", { min: 1 });
  const floodMin = numberParam(params, "minAboveHighFloodMm", { min: 1 });
  const subject = buildingSubject(model);
  const outcome = emptyOutcome();
  const datum = project?.plinthDatum;
  const measured = project?.plinthClearanceMm;
  if ((datum !== "ground" && datum !== "high-flood") || typeof measured !== "number" || !Number.isFinite(measured)) {
    outcome.skipped.push({
      elementId: subject.id,
      elementName: subject.name,
      needsProjectDetails: true,
      reason: "Select the plinth reference level and enter the vertical difference under Project details.",
    });
    return outcome;
  }
  const required = datum === "high-flood" ? floodMin : groundMin;
  const basis = datum === "high-flood" ? "high flood level" : "surrounding ground level";
  outcome.checkedElementIds.push(subject.id);
  if (isBelow(measured, required)) {
    outcome.findings.push({
      elementId: subject.id,
      elementName: subject.name,
      ifcGlobalId: subject.ifcGlobalId,
      measured,
      required,
      unit: "mm",
      comparison: "min",
      valueSource: "user",
      message: `The entered plinth elevation relative to ${basis} is ${formatMm(measured)}. The minimum is ${formatMm(required)} above that level.`,
    });
  }
  return outcome;
};
