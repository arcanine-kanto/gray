import { numberParam } from "../params";
import type { RuleEvaluator } from "../types";
import { emptyOutcome } from "./whole-building";

export const evaluateUdcprStairRiserCount: RuleEvaluator = (model, params) => {
  const maximum = numberParam(params, "maxRisers", { min: 1 });
  const outcome = emptyOutcome();
  for (const flight of model.stairFlights) {
    const count = flight.riserCount;
    if (count === null || !Number.isInteger(count) || count <= 0) {
      outcome.skipped.push({
        elementId: flight.id,
        elementName: flight.name,
        reason: "Export the declared number of risers for this IfcStairFlight.",
      });
      continue;
    }
    outcome.checkedElementIds.push(flight.id);
    if (count > maximum) {
      outcome.findings.push({
        elementId: flight.id,
        elementName: flight.name,
        ifcGlobalId: flight.ifcGlobalId,
        measured: count,
        required: maximum,
        unit: "count",
        comparison: "max",
        valueSource: "ifc",
        message: `The IFC stair flight declares ${count} risers. An applicable exit flight is limited to ${maximum} risers.`,
      });
    }
  }
  return outcome;
};
