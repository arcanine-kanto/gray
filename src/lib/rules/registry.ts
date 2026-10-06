/**
 * Maps a rule's `evaluatorId` to its evaluator function. Adding a rule = write an evaluator, register it here,
 * add a definition to rules.config.json. The engine itself never changes.
 */
import { evaluateDoorClearWidth } from "./evaluators/door-clear-width";
import { evaluateHabitableRoomMinArea } from "./evaluators/habitable-room-min-area";
import type { RuleEvaluator } from "./types";

const EVALUATORS: Readonly<Record<string, RuleEvaluator>> = {
  "door-clear-width": evaluateDoorClearWidth,
  "habitable-room-min-area": evaluateHabitableRoomMinArea,
};

export function getEvaluator(evaluatorId: string): RuleEvaluator | null {
  return Object.prototype.hasOwnProperty.call(EVALUATORS, evaluatorId) ? EVALUATORS[evaluatorId] : null;
}

export function evaluatorIds(): string[] {
  return Object.keys(EVALUATORS);
}
