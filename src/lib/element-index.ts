/** Looks up display facts about any element of a building model by its id (for the details card). Pure. */
import type { BuildingModel, ElementBase } from "@/lib/domain/types";

export interface ElementInfo {
  id: string;
  name: string;
  ifcType: string;
  ifcGlobalId: string;
  storeyName: string | null;
}

export function indexElements(building: BuildingModel): Map<string, ElementInfo> {
  const storeyName = new Map(building.storeys.map((s) => [s.id, s.name]));
  const all: ElementBase[] = [...building.spaces, ...building.doors, ...building.windows, ...building.stairFlights, ...building.walls];
  return new Map(
    all.map((e) => [e.id, { id: e.id, name: e.name, ifcType: e.ifcType, ifcGlobalId: e.ifcGlobalId, storeyName: e.storeyId ? (storeyName.get(e.storeyId) ?? null) : null }]),
  );
}
