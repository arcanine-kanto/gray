/** Test helper: builds an IfcReader from plain objects, in the same wrapped shape web-ifc returns. Not used by production code. */
import type { IfcLine } from "./ifc-values";
import type { IfcReader } from "./reader";

export const str = (value: string) => ({ type: 1, value });
export const num = (value: number, name = "IFCREAL") => ({ type: 4, value, name });
export const enumeration = (value: string) => ({ type: 3, value });
export const ref = (value: number) => ({ type: 5, value });
export const refs = (...ids: number[]) => ids.map(ref);

/** `lines` maps express id -> entity; each entity's numeric `type` is the IFC type code used by idsOfType. */
export function mockReader(lines: Record<number, IfcLine>): IfcReader {
  return {
    line: (id) => lines[id] ?? null,
    idsOfType: (type) =>
      Object.entries(lines)
        .filter(([, line]) => line.type === type)
        .map(([id]) => Number(id)),
  };
}
