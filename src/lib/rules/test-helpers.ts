/** Test helper: the shipped rule definitions, optionally restricted to some ids (in the given order). Not used by production code. */
import { defaultRuleDefinitions } from "./config";
import type { RuleDefinition } from "./types";

export function rulesNamed(...ids: string[]): RuleDefinition[] {
  const all = defaultRuleDefinitions();
  return ids.map((id) => {
    const rule = all.find((r) => r.id === id);
    if (!rule) throw new Error(`No shipped rule "${id}"`);
    return { ...rule, enabled: true };
  });
}

export const DOOR_AND_ROOM = ["door-clear-width", "habitable-room-min-area"] as const;

/** Historical placeholder checks enabled explicitly for regression tests. */
export function legacyScreeningRules(): RuleDefinition[] {
  return defaultRuleDefinitions().filter((rule) => !rule.verified).map((rule) => ({ ...rule, enabled: true }));
}
