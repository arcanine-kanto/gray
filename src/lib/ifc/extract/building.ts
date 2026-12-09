/** Storeys, doors, windows, stair flights, walls and slabs. Spaces are in spaces.ts (they need more). */
import { IFCBUILDINGSTOREY, IFCDOOR, IFCSLAB, IFCSTAIRFLIGHT, IFCWALL, IFCWINDOW } from "web-ifc";
import type { Door, Slab, StairFlight, Storey, Wall, Window } from "@/lib/domain/types";
import { lowestPlaneTriangles } from "../geometry-dims";
import { asBoolean, asNumber, asString } from "../ifc-values";
import { tidy } from "../ifc-values";
import { pickProperty } from "../properties";
import { baseElement, trackBase, type ExtractContext } from "./context";

/** IFC attribute holding a length -> mm, or null if the attribute is absent. */
const lengthMm = (ctx: ExtractContext, value: unknown): number | null => {
  const number = asNumber(value);
  return number === null ? null : tidy(number * ctx.units.lengthToMm);
};

export function extractStoreys(ctx: ExtractContext): Storey[] {
  return ctx.reader.idsOfType(IFCBUILDINGSTOREY).flatMap((id) => {
    const line = ctx.reader.line(id);
    if (!line) return [];
    const storey: Storey = {
      ...baseElement(ctx, id, line, "IfcBuildingStorey"),
      kind: "storey",
      elevationMm: lengthMm(ctx, line.Elevation),
    };
    ctx.track.record("IfcBuildingStorey", "Elevation", storey.elevationMm !== null);
    return [storey];
  });
}

export function extractDoors(ctx: ExtractContext): Door[] {
  return ctx.reader.idsOfType(IFCDOOR, true).flatMap((id) => {
    const line = ctx.reader.line(id);
    if (!line) return [];
    const door: Door = {
      ...baseElement(ctx, id, line, "IfcDoor"),
      kind: "door",
      declaredWidthMm: lengthMm(ctx, line.OverallWidth),
      declaredHeightMm: lengthMm(ctx, line.OverallHeight),
      isExternal: asBoolean(pickProperty(ctx.props.propsOf(id), ["Pset_DoorCommon"], "IsExternal")),
    };
    ctx.track.record("IfcDoor", "OverallWidth", door.declaredWidthMm !== null);
    ctx.track.record("IfcDoor", "OverallHeight", door.declaredHeightMm !== null);
    ctx.track.record("IfcDoor", "Pset_DoorCommon.IsExternal", door.isExternal !== null);
    trackBase(ctx, "IfcDoor", door);
    return [door];
  });
}

export function extractWindows(ctx: ExtractContext): Window[] {
  return ctx.reader.idsOfType(IFCWINDOW, true).flatMap((id) => {
    const line = ctx.reader.line(id);
    if (!line) return [];
    const window: Window = {
      ...baseElement(ctx, id, line, "IfcWindow"),
      kind: "window",
      declaredWidthMm: lengthMm(ctx, line.OverallWidth),
      declaredHeightMm: lengthMm(ctx, line.OverallHeight),
    };
    ctx.track.record("IfcWindow", "OverallWidth", window.declaredWidthMm !== null);
    ctx.track.record("IfcWindow", "OverallHeight", window.declaredHeightMm !== null);
    trackBase(ctx, "IfcWindow", window);
    return [window];
  });
}

export function extractStairFlights(ctx: ExtractContext): StairFlight[] {
  return ctx.reader.idsOfType(IFCSTAIRFLIGHT, true).flatMap((id) => {
    const line = ctx.reader.line(id);
    if (!line) return [];
    const props = ctx.props.propsOf(id);
    // Attribute names differ by schema: IFC2x3 "NumberOfRiser", IFC4 "NumberOfRisers". The same values often also sit in Pset_StairFlightCommon.
    const fromProps = (name: string) => asNumber(pickProperty(props, ["Pset_StairFlightCommon"], name));
    const flight: StairFlight = {
      ...baseElement(ctx, id, line, "IfcStairFlight"),
      kind: "stairFlight",
      riserCount: asNumber(line.NumberOfRisers) ?? asNumber(line.NumberOfRiser) ?? fromProps("NumberOfRisers") ?? fromProps("NumberOfRiser"),
      declaredRiserHeightMm: lengthMm(ctx, line.RiserHeight) ?? fromProps("RiserHeight"),
      declaredTreadLengthMm: lengthMm(ctx, line.TreadLength) ?? fromProps("TreadLength"),
    };
    ctx.track.record("IfcStairFlight", "NumberOfRisers", flight.riserCount !== null);
    ctx.track.record("IfcStairFlight", "RiserHeight", flight.declaredRiserHeightMm !== null);
    ctx.track.record("IfcStairFlight", "TreadLength", flight.declaredTreadLengthMm !== null);
    trackBase(ctx, "IfcStairFlight", flight);
    return [flight];
  });
}

/** Slab types whose underside is a floor that counts towards built-up area. Roofs and landings do not. */
const FLOOR_SLAB_TYPES = new Set(["FLOOR", "BASESLAB"]);

export function extractSlabs(ctx: ExtractContext): Slab[] {
  return ctx.reader.idsOfType(IFCSLAB, true).flatMap((id) => {
    const line = ctx.reader.line(id);
    if (!line) return [];
    const type = asString(line.PredefinedType)?.toUpperCase() ?? null;
    const predefinedType = type === "NOTDEFINED" ? null : type;
    const mesh = ctx.meshes.get(String(id));
    const slab: Slab = {
      ...baseElement(ctx, id, line, "IfcSlab"),
      kind: "slab",
      predefinedType,
      // Only floor slabs are measured, so only they carry their outline (roof slabs can be large and are never needed).
      planTrianglesMm: mesh && predefinedType !== null && FLOOR_SLAB_TYPES.has(predefinedType) ? lowestPlaneTriangles(mesh) : [],
    };
    ctx.track.record("IfcSlab", "PredefinedType", slab.predefinedType !== null);
    trackBase(ctx, "IfcSlab", slab);
    return [slab];
  });
}

export function extractWalls(ctx: ExtractContext): Wall[] {
  return ctx.reader.idsOfType(IFCWALL, true).flatMap((id) => {
    const line = ctx.reader.line(id);
    if (!line) return [];
    const wall: Wall = {
      ...baseElement(ctx, id, line, "IfcWall"),
      kind: "wall",
      isExternal: asBoolean(pickProperty(ctx.props.propsOf(id), ["Pset_WallCommon"], "IsExternal")),
    };
    ctx.track.record("IfcWall", "Pset_WallCommon.IsExternal", wall.isExternal !== null);
    trackBase(ctx, "IfcWall", wall);
    return [wall];
  });
}
