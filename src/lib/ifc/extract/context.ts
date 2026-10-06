/** Shared helpers for the per-entity extractors. */
import { IFCBUILDINGSTOREY, IFCRELAGGREGATES, IFCRELCONTAINEDINSPATIALSTRUCTURE } from "web-ifc";
import type { ElementBase, ElementMesh, MissingField } from "@/lib/domain/types";
import { computeMeshMetrics } from "../geometry-dims";
import { asRef, asRefList, asString, type IfcLine } from "../ifc-values";
import type { PropertyIndex } from "../properties";
import type { IfcReader } from "../reader";
import type { ProjectUnits } from "../units";

/** Counts, per entity and field, how many elements had the value and how many did not. */
export class FieldTracker {
  private readonly rows = new Map<string, MissingField>();

  record(entity: string, field: string, present: boolean): void {
    const rowKey = `${entity}\u0000${field}`;
    const row = this.rows.get(rowKey) ?? { entity, field, missing: 0, total: 0 };
    row.total += 1;
    if (!present) row.missing += 1;
    this.rows.set(rowKey, row);
  }

  toMissing(): MissingField[] {
    return [...this.rows.values()];
  }
}

export interface ExtractContext {
  reader: IfcReader;
  props: PropertyIndex;
  units: ProjectUnits;
  /** Every mesh we have, by element id (drawable elements and spaces). */
  meshes: Map<string, ElementMesh>;
  /** The storey an element belongs to (directly or through its parents), as an element id. */
  storeyOf(expressId: number): string | null;
  track: FieldTracker;
}

/** Build the child -> parent map from "contained in" and "aggregates" relations and return a storey lookup. */
export function createStoreyLookup(reader: IfcReader): (expressId: number) => string | null {
  const parentOf = new Map<number, number>();
  for (const id of reader.idsOfType(IFCRELCONTAINEDINSPATIALSTRUCTURE)) {
    const rel = reader.line(id);
    const parent = rel ? asRef(rel.RelatingStructure) : null;
    if (rel && parent !== null) for (const child of asRefList(rel.RelatedElements)) parentOf.set(child, parent);
  }
  for (const id of reader.idsOfType(IFCRELAGGREGATES)) {
    const rel = reader.line(id);
    const parent = rel ? asRef(rel.RelatingObject) : null;
    if (rel && parent !== null) for (const child of asRefList(rel.RelatedObjects)) parentOf.set(child, parent);
  }
  return (expressId) => {
    let current = expressId;
    for (let step = 0; step < 12; step++) {
      // e.g. flight -> stair -> storey, or space -> storey
      const parent = parentOf.get(current);
      if (parent === undefined) return null;
      if (reader.line(parent)?.type === IFCBUILDINGSTOREY) return String(parent);
      current = parent;
    }
    return null;
  };
}

/** The fields every element has: ids, name, storey, and the measurements taken from its mesh. */
export function baseElement(ctx: ExtractContext, expressId: number, line: IfcLine, ifcType: string): ElementBase {
  const id = String(expressId);
  const metrics = ctx.meshes.has(id) ? computeMeshMetrics(ctx.meshes.get(id)!) : null;
  return {
    id,
    expressId,
    ifcGlobalId: asString(line.GlobalId) ?? "",
    name: asString(line.Name) ?? `${ifcType} #${expressId}`,
    ifcType,
    storeyId: ctx.storeyOf(expressId),
    bbox: metrics?.bbox ?? null,
    geometryDims: metrics?.dims ?? null,
  };
}

/** Record the checks every element kind shares (is there geometry, is it on a storey). */
export function trackBase(ctx: ExtractContext, entity: string, element: ElementBase, requireStorey = true): void {
  ctx.track.record(entity, "geometry", element.geometryDims !== null);
  if (requireStorey) ctx.track.record(entity, "storey", element.storeyId !== null);
}
