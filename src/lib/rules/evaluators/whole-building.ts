/**
 * Shared by the plot-level rules (height, FSI, ground coverage), whose findings are about the whole building, not one element.
 * They are reported against the IfcBuilding. It has no mesh, so the viewer draws no pin for it; the results list it as "Whole building".
 */
import type { BuildingModel } from "@/lib/domain/types";
import type { RuleOutcome } from "../types";

/** Id used when a file has no IfcBuilding, so whole-building results still have something to point at. */
export const FALLBACK_BUILDING_ID = "building";

export interface BuildingSubject {
  id: string;
  ifcGlobalId: string;
  name: string;
}

export function buildingSubject(model: BuildingModel): BuildingSubject {
  return model.building ?? { id: FALLBACK_BUILDING_ID, ifcGlobalId: "", name: "Building" };
}

export const emptyOutcome = (): RuleOutcome => ({ checkedElementIds: [], fallbackElementIds: [], notApplicableElementIds: [], findings: [], skipped: [], notes: [] });

/** "plot area and permissible FSI": the missing Project details fields, in words. */
export function missingFields(fields: Record<string, unknown>): string[] {
  return Object.entries(fields)
    .filter(([, value]) => value === null)
    .map(([label]) => label);
}

export function joinWords(words: readonly string[]): string {
  return words.length <= 1 ? (words[0] ?? "") : `${words.slice(0, -1).join(", ")} and ${words[words.length - 1]}`;
}

/** How floor area was measured, for messages. Says which way the estimate errs. */
export function areaBasis(method: "slabs" | "rooms"): string {
  return method === "slabs"
    ? "gross floor area measured from the floor slabs in the 3D model (it includes walls, balconies, shafts and stair wells, which the regulation may exclude, so it can overstate)"
    : "the sum of room areas, because the file has no typed floor slabs (it leaves out wall thickness, so it understates)";
}
