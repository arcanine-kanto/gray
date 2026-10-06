/**
 * Property sets and quantity sets, flattened to simple lookups.
 *
 * IFC attaches data to an element indirectly:  element <- IfcRelDefinesByProperties -> IfcPropertySet -> IfcPropertySingleValue.
 * Instead of asking web-ifc to resolve this per element (slow, and it drags in owner-history noise), we read every relation
 * once into an index, then resolve each set only when an element asks (and cache it: type-level sets are shared by many elements).
 *
 * All length and area values are converted to mm / mm^2 here, using the property's own `Unit` if it has one, otherwise the project unit.
 * Only standard-named sets are looked up by callers; vendor sets (e.g. "PSet_Revit_Dimensions") are never read as if they were standard.
 */
import { IFCRELDEFINESBYPROPERTIES, IFCRELDEFINESBYTYPE } from "web-ifc";
import { asNumber, asRef, asRefList, asString, asBoolean, measureName, tidy, unwrap, type IfcLine } from "./ifc-values";
import type { IfcReader } from "./reader";
import { unitEntityToMm, type ProjectUnits } from "./units";

export type PropValue = string | number | boolean;

export interface ElementProps {
  /** key: "<set name>.<property name>" in lower case. Lengths in mm, areas in mm^2. */
  properties: Map<string, PropValue>;
  /** key as above. Lengths in mm, areas in mm^2 (other quantity kinds are ignored). */
  quantities: Map<string, number>;
}

export interface PropertyIndex {
  propsOf(elementId: number): ElementProps;
}

const key = (set: string, name: string) => `${set}.${name}`.toLowerCase();

/** Value of the first set (in the order given) that defines this property, else null. */
export function pickProperty(props: ElementProps, sets: readonly string[], name: string): PropValue | null {
  for (const set of sets) {
    const value = props.properties.get(key(set, name));
    if (value !== undefined) return value;
  }
  return null;
}

/**
 * Quantity from the first listed set that has it. If `anySet` and none do, accept the same-named quantity from ANY quantity set
 * (exporters name the set inconsistently: "Qto_SpaceBaseQuantities", "BaseQuantities", "Base Quantities"...).
 */
export function pickQuantity(props: ElementProps, sets: readonly string[], name: string, anySet = true): number | null {
  for (const set of sets) {
    const value = props.quantities.get(key(set, name));
    if (value !== undefined) return value;
  }
  if (anySet) {
    const suffix = `.${name}`.toLowerCase();
    for (const [k, v] of props.quantities) if (k.endsWith(suffix)) return v;
  }
  return null;
}

interface ParsedSet {
  properties: Map<string, PropValue>;
  quantities: Map<string, number>;
}

export function buildPropertyIndex(reader: IfcReader, units: ProjectUnits): PropertyIndex {
  // element -> definitions attached to it
  const definitionsOf = new Map<number, number[]>();
  for (const relId of reader.idsOfType(IFCRELDEFINESBYPROPERTIES)) {
    const rel = reader.line(relId);
    if (!rel) continue;
    const definitions = [asRef(rel.RelatingPropertyDefinition), ...asRefList(rel.RelatingPropertyDefinition)].filter((d): d is number => d !== null);
    for (const element of asRefList(rel.RelatedObjects)) {
      const list = definitionsOf.get(element) ?? [];
      list.push(...definitions);
      definitionsOf.set(element, list);
    }
  }
  // element -> its type object (types carry shared property sets)
  const typeOf = new Map<number, number>();
  for (const relId of reader.idsOfType(IFCRELDEFINESBYTYPE)) {
    const rel = reader.line(relId);
    const type = rel ? asRef(rel.RelatingType) : null;
    if (rel && type !== null) for (const element of asRefList(rel.RelatedObjects)) typeOf.set(element, type);
  }

  const parsedSets = new Map<number, ParsedSet | null>();

  /** Convert a number written in `unitId` (or the project unit) to mm / mm^2 depending on what it measures. */
  function convert(value: number, kind: "length" | "area" | "other", unitId: number | null): number {
    if (kind === "other") return value;
    const own = unitId === null ? null : unitEntityToMm(reader, unitId);
    if (own && own.kind === kind) return tidy(value * own.factor);
    return tidy(value * (kind === "length" ? units.lengthToMm : units.areaToMm2));
  }

  function parseSet(id: number): ParsedSet | null {
    if (parsedSets.has(id)) return parsedSets.get(id) ?? null;
    const set = reader.line(id);
    const setName = set ? asString(set.Name) : null;
    let result: ParsedSet | null = null;
    if (set && setName) {
      result = { properties: new Map(), quantities: new Map() };
      for (const itemId of asRefList(set.HasProperties)) {
        const item = reader.line(itemId);
        const name = item ? asString(item.Name) : null;
        if (!item || !name || item.NominalValue === undefined || item.NominalValue === null) continue; // only IfcPropertySingleValue is read
        const value = readNominalValue(item, convert);
        if (value !== null) result.properties.set(key(setName, name), value);
      }
      for (const itemId of asRefList(set.Quantities)) {
        const item = reader.line(itemId);
        const name = item ? asString(item.Name) : null;
        if (!item || !name) continue;
        const unitId = asRef(item.Unit);
        const length = asNumber(item.LengthValue);
        const area = asNumber(item.AreaValue);
        if (length !== null) result.quantities.set(key(setName, name), convert(length, "length", unitId));
        else if (area !== null) result.quantities.set(key(setName, name), convert(area, "area", unitId));
      }
    }
    parsedSets.set(id, result);
    return result;
  }

  function mergeInto(target: ElementProps, definitionIds: number[]) {
    for (const id of definitionIds) {
      const parsed = parseSet(id);
      if (!parsed) continue;
      for (const [k, v] of parsed.properties) target.properties.set(k, v);
      for (const [k, v] of parsed.quantities) target.quantities.set(k, v);
    }
  }

  return {
    propsOf(elementId) {
      const result: ElementProps = { properties: new Map(), quantities: new Map() };
      // Type-level first, then the element's own sets override them.
      const type = typeOf.get(elementId);
      const typeLine = type === undefined ? null : reader.line(type);
      if (typeLine) mergeInto(result, asRefList(typeLine.HasPropertySets));
      mergeInto(result, definitionsOf.get(elementId) ?? []);
      return result;
    },
  };
}

/** The NominalValue of an IfcPropertySingleValue as a plain value, with lengths/areas converted. */
function readNominalValue(
  item: IfcLine,
  convert: (value: number, kind: "length" | "area" | "other", unitId: number | null) => number,
): PropValue | null {
  const measure = measureName(item.NominalValue) ?? "";
  const raw = unwrap(item.NominalValue);
  if (measure === "IFCBOOLEAN" || measure === "IFCLOGICAL") return asBoolean(item.NominalValue);
  if (typeof raw === "boolean" || typeof raw === "string") return raw;
  if (typeof raw !== "number" || !Number.isFinite(raw)) return null;
  const kind = measure.includes("LENGTHMEASURE") ? "length" : measure.includes("AREAMEASURE") ? "area" : "other";
  return convert(raw, kind, asRef(item.Unit));
}
