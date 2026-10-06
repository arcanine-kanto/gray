/**
 * Project units -> millimetres. The single place where property/quantity values are converted.
 *
 * (Geometry is different: web-ifc already returns metres whatever the file declares, see geometry.ts.)
 *
 * IFC declares units in IfcUnitAssignment. A unit is either
 *   - an IfcSIUnit: optional SI prefix + METRE / SQUARE_METRE (e.g. MILLI METRE), or
 *   - an IfcConversionBasedUnit: a factor to another unit (e.g. FOOT = 0.3048 METRE).
 */
import { IFCUNITASSIGNMENT } from "web-ifc";
import { asNumber, asRef, asRefList, asString, type IfcLine } from "./ifc-values";
import type { IfcReader } from "./reader";

const SI_PREFIX: Record<string, number> = {
  EXA: 1e18, PETA: 1e15, TERA: 1e12, GIGA: 1e9, MEGA: 1e6, KILO: 1e3, HECTO: 1e2, DECA: 10,
  DECI: 1e-1, CENTI: 1e-2, MILLI: 1e-3, MICRO: 1e-6, NANO: 1e-9, PICO: 1e-12, FEMTO: 1e-15, ATTO: 1e-18,
};

export interface ProjectUnits {
  lengthToMm: number;
  areaToMm2: number;
  /** True if no length unit was declared and the IFC default (metres) was used. */
  lengthAssumed: boolean;
  notes: string[];
}

/**
 * Size of a unit expressed in SI base units (metres for a length unit, square metres for an area unit).
 * Returns null if the unit is not understood. `depth` guards against reference loops in a broken file.
 */
export function unitToSi(reader: IfcReader, unit: IfcLine | null, depth = 0): number | null {
  if (!unit || depth > 5) return null;

  // IfcConversionBasedUnit: ConversionFactor -> IfcMeasureWithUnit { ValueComponent, UnitComponent }
  const conversionRef = asRef(unit.ConversionFactor);
  if (conversionRef !== null) {
    const measure = reader.line(conversionRef);
    const value = measure ? asNumber(measure.ValueComponent) : null;
    const inner = measure ? unitToSi(reader, reader.line(asRef(measure.UnitComponent) ?? -1), depth + 1) : null;
    return value !== null && inner !== null ? value * inner : null;
  }

  // IfcSIUnit
  const name = asString(unit.Name);
  const prefix = asString(unit.Prefix);
  const prefixFactor = prefix === null ? 1 : SI_PREFIX[prefix.toUpperCase()];
  if (prefixFactor === undefined) return null;
  if (name === "METRE") return prefixFactor;
  // A prefix on SQUARE_METRE is ambiguous in the standard; we read it as "prefix applied to the metre, then squared" (MILLI -> mm^2).
  if (name === "SQUARE_METRE") return prefixFactor * prefixFactor;
  return null;
}

export function readProjectUnits(reader: IfcReader): ProjectUnits {
  const notes: string[] = [];
  let lengthUnit: IfcLine | null = null;
  let areaUnit: IfcLine | null = null;

  const assignmentId = reader.idsOfType(IFCUNITASSIGNMENT)[0];
  const assignment = assignmentId === undefined ? null : reader.line(assignmentId);
  for (const id of assignment ? asRefList(assignment.Units) : []) {
    const unit = reader.line(id);
    const unitType = unit ? asString(unit.UnitType) : null;
    if (unitType === "LENGTHUNIT" && !lengthUnit) lengthUnit = unit;
    if (unitType === "AREAUNIT" && !areaUnit) areaUnit = unit;
  }

  // Length. Default when undeclared: metres, because that is the IFC default AND what web-ifc applies to geometry,
  // so properties and geometry stay consistent.
  let lengthToMm = 1000;
  let lengthAssumed = false;
  const lengthSi = unitToSi(reader, lengthUnit);
  if (lengthSi !== null && lengthSi > 0) {
    lengthToMm = lengthSi * 1000;
  } else {
    lengthAssumed = true;
    notes.push(
      lengthUnit
        ? "The file's length unit could not be understood; assumed metres (the IFC default)."
        : "The file declares no length unit; assumed metres (the IFC default), the same as the geometry engine.",
    );
  }

  // Area. Default when undeclared: the square of the length unit.
  let areaToMm2 = lengthToMm * lengthToMm;
  const areaSi = unitToSi(reader, areaUnit);
  if (areaSi !== null && areaSi > 0) {
    areaToMm2 = areaSi * 1e6;
  } else {
    notes.push("The file declares no usable area unit; areas are assumed to be the square of the length unit.");
  }

  return { lengthToMm, areaToMm2, lengthAssumed, notes };
}

/** Convert a value written in a given unit entity (e.g. a property's own `Unit`) to mm, if it is a length or area unit. */
export function unitEntityToMm(reader: IfcReader, unitId: number): { kind: "length" | "area"; factor: number } | null {
  const unit = reader.line(unitId);
  const unitType = unit ? asString(unit.UnitType) : null;
  const si = unitToSi(reader, unit);
  if (si === null) return null;
  if (unitType === "LENGTHUNIT") return { kind: "length", factor: si * 1000 };
  if (unitType === "AREAUNIT") return { kind: "area", factor: si * 1e6 };
  return null;
}
