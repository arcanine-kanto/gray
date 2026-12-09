/**
 * Looks up display facts about any element of a building model by its id, and describes it in plain words. Pure.
 *
 * Why descriptions: Revit-style names such as "M_Single-Flush:0762 x 2032mm:0762 x 2032mm:150257" say nothing about WHICH door it is (four doors of
 * one type differ only by a trailing id). So an element is described by what it is, its size and where it is:
 *   label  "Door 762 × 2032 mm"
 *   where  "Level 1 · near A101 Foyer, A103 Kitchen, A104 Bathroom 1"
 * (A stair flight says "in A105 Stair": the room whose plan contains its middle.) "near" is deliberate: it comes from bounding boxes (rooms within 300 mm of the door on the same storey), not from the real door-to-room relation.
 * A name that a person chose ("Store door") is kept as the label.
 */
import type { BuildingModel, Box3, ElementBase, Space } from "@/lib/domain/types";
import { friendlyType } from "@/lib/rules/format";
import { overlapsNear } from "@/lib/rules/evaluators/spatial";
import { buildingSubject } from "@/lib/rules/evaluators/whole-building";

export interface ElementInfo {
  id: string;
  /** The IFC Name exactly as in the file. */
  name: string;
  ifcType: string;
  ifcGlobalId: string;
  storeyName: string | null;
  /** Short plain-language name: "Door 762 × 2032 mm", "A202 Bedroom 1", or the file's own name when it is a human one. */
  label: string;
  /** Where it is: "Level 1 · near A101 Foyer, A103 Kitchen". Empty when nothing is known. */
  where: string;
}

/** How the building appears in the results when a plot rule (height, FSI, coverage) reports on it. */
export const WHOLE_BUILDING_LABEL = "Whole building";

const NEAR_ROOM_TOLERANCE_MM = 300;
const MAX_NEAR_ROOMS = 3;

/** True for names an exporter generated ("Family:Type:Id", "IfcDoor #123"), which tell a person nothing. */
export const looksGenerated = (name: string): boolean => name.trim() === "" || name.includes(":") || /^Ifc[A-Za-z]*\s*#?\d+$/.test(name.trim()) || /#\d+$/.test(name);

const size = (width: number | null | undefined, height: number | null | undefined): string | null =>
  width && height ? `${Math.round(width)} × ${Math.round(height)} mm` : null;

/** Gap between two boxes in plan (0 when they overlap). */
function planGap(a: Box3, b: Box3): number {
  const dx = Math.max(0, a.min.x - b.max.x, b.min.x - a.max.x);
  const dy = Math.max(0, a.min.y - b.max.y, b.min.y - a.max.y);
  return Math.hypot(dx, dy);
}

/** The rooms on the same storey that touch or nearly touch this element, closest first. */
function nearRooms(element: ElementBase, spaces: readonly Space[]): string[] {
  const box = element.bbox;
  if (!box) return [];
  return spaces
    .filter((s) => s.bbox && (element.storeyId === null || s.storeyId === null || element.storeyId === s.storeyId) && overlapsNear(box, s.bbox, NEAR_ROOM_TOLERANCE_MM))
    .sort((a, b) => planGap(box, a.bbox!) - planGap(box, b.bbox!) || a.name.localeCompare(b.name))
    .slice(0, MAX_NEAR_ROOMS)
    .map((s) => roomLabel(s));
}

/** The rooms on the same storey whose plan contains the middle of a large element (a stair flight), smallest room first. */
function roomsAround(element: ElementBase, spaces: readonly Space[]): string[] {
  const box = element.bbox;
  if (!box) return [];
  const cx = (box.min.x + box.max.x) / 2;
  const cy = (box.min.y + box.max.y) / 2;
  const area = (b: Box3) => (b.max.x - b.min.x) * (b.max.y - b.min.y);
  return spaces
    .filter(
      (s) =>
        s.bbox &&
        (element.storeyId === null || s.storeyId === null || element.storeyId === s.storeyId) &&
        s.bbox.min.x <= cx && cx <= s.bbox.max.x && s.bbox.min.y <= cy && cy <= s.bbox.max.y &&
        s.bbox.max.z >= box.min.z && s.bbox.min.z <= box.max.z,
    )
    .sort((a, b) => area(a.bbox!) - area(b.bbox!) || a.name.localeCompare(b.name))
    .slice(0, 2)
    .map((s) => roomLabel(s));
}

/** "A101 Foyer": the room's name and long name, without repeated words. */
export function roomLabel(space: Space): string {
  const words: string[] = [];
  for (const word of (space.classificationText || space.name).split(/\s+/)) if (word && !words.includes(word)) words.push(word);
  return words.join(" ") || space.name;
}

const cache = new WeakMap<BuildingModel, Map<string, ElementInfo>>();

export function indexElements(building: BuildingModel): Map<string, ElementInfo> {
  const cached = cache.get(building);
  if (cached) return cached;
  const storeyName = new Map(building.storeys.map((s) => [s.id, s.name]));
  const info = new Map<string, ElementInfo>();

  const add = (element: ElementBase, label: string, extra: string[]) => {
    const storey = element.storeyId ? (storeyName.get(element.storeyId) ?? null) : null;
    info.set(element.id, {
      id: element.id,
      name: element.name,
      ifcType: element.ifcType,
      ifcGlobalId: element.ifcGlobalId,
      storeyName: storey,
      label,
      where: [storey, ...extra].filter((part): part is string => Boolean(part)).join(" · "),
    });
  };
  const near = (element: ElementBase): string[] => {
    const rooms = nearRooms(element, building.spaces);
    return rooms.length > 0 ? [`near ${rooms.join(", ")}`] : [];
  };
  const inside = (element: ElementBase): string[] => {
    const rooms = roomsAround(element, building.spaces);
    return rooms.length > 0 ? [`in ${rooms.join(", ")}`] : [];
  };
  /** The file's own name if a person chose it; otherwise "Door 762 × 2032 mm". */
  const labelFor = (element: ElementBase, sizeText: string | null): string =>
    looksGenerated(element.name) ? [friendlyType(element.ifcType), sizeText].filter(Boolean).join(" ") : element.name;

  for (const space of building.spaces) add(space, roomLabel(space), []);
  for (const door of building.doors) {
    const dims = size(door.declaredWidthMm ?? door.geometryDims?.widthMm, door.declaredHeightMm ?? door.geometryDims?.heightMm);
    add(door, labelFor(door, dims), near(door));
  }
  for (const window of building.windows) {
    const dims = size(window.declaredWidthMm ?? window.geometryDims?.widthMm, window.declaredHeightMm ?? window.geometryDims?.heightMm);
    add(window, labelFor(window, dims), near(window));
  }
  for (const flight of building.stairFlights) add(flight, labelFor(flight, flight.riserCount ? `${flight.riserCount} risers` : null), inside(flight));
  for (const wall of building.walls) add(wall, labelFor(wall, null), []);
  // Plot rules (height, FSI, ground coverage) report against the building itself.
  const whole = buildingSubject(building);
  info.set(whole.id, { id: whole.id, name: whole.name, ifcType: "IfcBuilding", ifcGlobalId: whole.ifcGlobalId, storeyName: null, label: WHOLE_BUILDING_LABEL, where: "" });
  cache.set(building, info);
  return info;
}
