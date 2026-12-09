/**
 * Maps a rule's `evaluatorId` to its evaluator function. Adding a rule = write an evaluator, register it here,
 * add a definition to rules.config.json. The engine itself never changes.
 */
import { evaluateBuildingHeightMax } from "./evaluators/building-height-max";
import { evaluateDoorClearWidth } from "./evaluators/door-clear-width";
import { evaluateFsiMax } from "./evaluators/fsi-max";
import { evaluateGroundCoverageMax } from "./evaluators/ground-coverage-max";
import { evaluateHabitableRoomMinArea } from "./evaluators/habitable-room-min-area";
import { evaluateMinCeilingHeight } from "./evaluators/min-ceiling-height";
import { evaluateStairRiserTread } from "./evaluators/stair-riser-tread";
import { evaluateUdcprPlinth } from "./evaluators/udcpr-plinth";
import { evaluateUdcprKitchenHeight, evaluateUdcprSanitaryHeight, evaluateUdcprSanitarySize } from "./evaluators/udcpr-rooms";
import { evaluateUdcprStairRiserCount } from "./evaluators/udcpr-stair-riser-count";
import { evaluateWindowFloorAreaRatio } from "./evaluators/window-floor-area-ratio";
import type { RuleEvaluator } from "./types";

const EVALUATORS: Readonly<Record<string, RuleEvaluator>> = {
  "door-clear-width": evaluateDoorClearWidth,
  "habitable-room-min-area": evaluateHabitableRoomMinArea,
  "min-ceiling-height": evaluateMinCeilingHeight,
  "stair-riser-tread": evaluateStairRiserTread,
  "window-floor-area-ratio": evaluateWindowFloorAreaRatio,
  "building-height-max": evaluateBuildingHeightMax,
  "fsi-max": evaluateFsiMax,
  "ground-coverage-max": evaluateGroundCoverageMax,
  "udcpr-kitchen-height": evaluateUdcprKitchenHeight,
  "udcpr-sanitary-height": evaluateUdcprSanitaryHeight,
  "udcpr-sanitary-size": evaluateUdcprSanitarySize,
  "udcpr-plinth": evaluateUdcprPlinth,
  "udcpr-stair-riser-count": evaluateUdcprStairRiserCount,
};

export function getEvaluator(evaluatorId: string): RuleEvaluator | null {
  return Object.prototype.hasOwnProperty.call(EVALUATORS, evaluatorId) ? EVALUATORS[evaluatorId] : null;
}

export function evaluatorIds(): string[] {
  return Object.keys(EVALUATORS);
}
