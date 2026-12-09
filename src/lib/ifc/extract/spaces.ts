import { IFCRELSPACEBOUNDARY, IFCSPACE } from "web-ifc";
import type { Space, Window } from "@/lib/domain/types";
import { asRef, asString } from "../ifc-values";
import { pickQuantity } from "../properties";
import { baseElement, trackBase, type ExtractContext } from "./context";

/** Where exporters put room quantities. The first that has the quantity wins; any other quantity set is a last resort. */
const SPACE_QUANTITY_SETS = ["Qto_SpaceBaseQuantities", "BaseQuantities"] as const;

/** Name, LongName and ObjectType joined, skipping repeats (exporters often write the same words in all three). */
export function classificationText(parts: (string | null)[]): string {
  const seen = new Set<string>();
  const distinct: string[] = [];
  for (const part of parts) {
    if (part === null || seen.has(part.toLowerCase())) continue;
    seen.add(part.toLowerCase());
    distinct.push(part);
  }
  return distinct.join(" ");
}

export function extractSpaces(ctx: ExtractContext, windows: readonly Window[]): Space[] {
  // space -> the elements bounding it (IfcRelSpaceBoundary and its 1st/2nd level subtypes)
  const boundaries = new Map<number, number[]>();
  for (const id of ctx.reader.idsOfType(IFCRELSPACEBOUNDARY, true)) {
    const rel = ctx.reader.line(id);
    const space = rel ? asRef(rel.RelatingSpace) : null;
    const element = rel ? asRef(rel.RelatedBuildingElement) : null;
    if (space === null) continue;
    const list = boundaries.get(space) ?? [];
    if (element !== null) list.push(element);
    boundaries.set(space, list);
  }
  const windowIds = new Set(windows.map((w) => w.expressId));

  return ctx.reader.idsOfType(IFCSPACE, true).flatMap((id) => {
    const line = ctx.reader.line(id);
    if (!line) return [];
    const props = ctx.props.propsOf(id);
    const bounding = boundaries.get(id);
    const longName = asString(line.LongName);
    const space: Space = {
      ...baseElement(ctx, id, line, "IfcSpace"),
      kind: "space",
      classificationText: classificationText([asString(line.Name), longName, asString(line.ObjectType)]),
      roomUseLabel: longName ?? undefined,
      declaredNetFloorAreaMm2: pickQuantity(props, SPACE_QUANTITY_SETS, "NetFloorArea"),
      declaredHeightMm: pickQuantity(props, SPACE_QUANTITY_SETS, "Height"),
      declaredFinishCeilingHeightMm: pickQuantity(props, SPACE_QUANTITY_SETS, "FinishCeilingHeight"),
      boundaryWindowIds: bounding === undefined ? null : bounding.filter((e) => windowIds.has(e)).map(String),
    };
    ctx.track.record("IfcSpace", "Name / LongName", space.classificationText !== "");
    ctx.track.record("IfcSpace", "NetFloorArea (quantity)", space.declaredNetFloorAreaMm2 !== null);
    ctx.track.record("IfcSpace", "Height (quantity)", space.declaredHeightMm !== null);
    ctx.track.record("IfcSpace", "FinishCeilingHeight (quantity)", space.declaredFinishCeilingHeightMm !== null);
    ctx.track.record("IfcSpace", "space boundaries", space.boundaryWindowIds !== null);
    trackBase(ctx, "IfcSpace", space);
    return [space];
  });
}
