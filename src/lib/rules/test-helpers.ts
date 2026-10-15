/** Test helper: the shipped rule definitions, optionally restricted to some ids (in the given order). Not used by production code. */
import { defaultRuleDefinitions } from "./config";
import type { RuleDefinition } from "./types";

export function rulesNamed(...ids: string[]): RuleDefinition[] {
  const all = defaultRuleDefinitions();
  return ids.map((id) => {
    const rule = all.find((r) => r.id === id);
    if (!rule) throw new Error(`No shipped rule "${id}"`);
    return rule;
  });
}

export const DOOR_AND_ROOM = ["door-clear-width", "habitable-room-min-area"] as const;
