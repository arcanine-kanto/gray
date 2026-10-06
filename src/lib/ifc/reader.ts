/**
 * The minimal view of an open IFC model that extraction needs. Two implementations:
 *  - createWebIfcReader (below): the real thing, backed by web-ifc
 *  - plain mock objects in unit tests, so unit/property logic is tested without WebAssembly
 */
import type { IfcAPI } from "web-ifc";
import type { IfcLine } from "./ifc-values";

export interface IfcReader {
  /** Attributes of one entity (includes `type`, the numeric IFC type code), or null if the id is invalid. */
  line(expressId: number): IfcLine | null;
  /** Ids of all entities of a type; with `includeInherited` also its subtypes (IfcWall -> IfcWallStandardCase). */
  idsOfType(type: number, includeInherited?: boolean): number[];
}

export function createWebIfcReader(api: IfcAPI, modelId: number): IfcReader {
  const cache = new Map<number, IfcLine | null>(); // psets are shared by many elements; read each only once
  return {
    line(expressId) {
      if (cache.has(expressId)) return cache.get(expressId) ?? null;
      let result: IfcLine | null;
      try {
        result = api.GetLine(modelId, expressId) as IfcLine; // web-ifc types this `any`; every attribute is read via ifc-values helpers
      } catch {
        result = null; // dangling reference in a broken file
      }
      cache.set(expressId, result);
      return result;
    },
    idsOfType(type, includeInherited = false) {
      const vector = api.GetLineIDsWithType(modelId, type, includeInherited);
      const ids: number[] = [];
      for (let i = 0; i < vector.size(); i++) ids.push(vector.get(i));
      return ids;
    },
  };
}
