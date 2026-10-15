/**
 * Small builders for MOCK building models used in tests and in the "demo failing model" of the UI.
 *
 * Each builder fills every field with a neutral default, so a test states only what it cares about:
 *     makeDoor(3, { declaredWidthMm: 700 })
 * Ids are explicit numbers (id = String(expressId), as in a real parsed model), so there is no hidden counter and tests are deterministic.
 * A box helper keeps bbox and measured sizes consistent with each other.
 */
import type { Box3, Door, ElementBase, GeometryDims, Slab, Space, StairFlight, Storey, Wall, Window } from "../types";

export interface BoxSpec {
  x: number;
  y: number;
  z: number;
  /** Extent along X, Y and Z in mm. */
  dx: number;
  dy: number;
  dz: number;
}

/** bbox and measured sizes of an axis-aligned box. Width is the longer plan side, as in the real parser. */
export function boxGeometry(box: BoxSpec): { bbox: Box3; geometryDims: GeometryDims } {
  return {
    bbox: { min: { x: box.x, y: box.y, z: box.z }, max: { x: box.x + box.dx, y: box.y + box.dy, z: box.z + box.dz } },
    geometryDims: {
      widthMm: Math.max(box.dx, box.dy),
      depthMm: Math.min(box.dx, box.dy),
      heightMm: box.dz,
      footprintAreaMm2: box.dx * box.dy,
    },
  };
}

type Common = Partial<Pick<ElementBase, "name" | "storeyId" | "bbox" | "geometryDims" | "ifcGlobalId">> & { box?: BoxSpec | null };

function base(id: number, ifcType: string, common: Common): ElementBase {
  const geometry = common.box ? boxGeometry(common.box) : null;
  return {
    id: String(id),
    expressId: id,
    ifcGlobalId: common.ifcGlobalId ?? `GID-${id}`,
    name: common.name ?? `${ifcType} #${id}`,
    ifcType,
    storeyId: common.storeyId ?? null,
    // An explicit `bbox` / `geometryDims` (including null = "no geometry") overrides the box.
    bbox: common.bbox !== undefined ? common.bbox : (geometry?.bbox ?? null),
    geometryDims: common.geometryDims !== undefined ? common.geometryDims : (geometry?.geometryDims ?? null),
  };
}

export function makeStorey(id: number, o: Common & { elevationMm?: number | null } = {}): Storey {
  return { ...base(id, "IfcBuildingStorey", o), kind: "storey", elevationMm: o.elevationMm ?? null };
}

export function makeSpace(
  id: number,
  o: Common & {
    classificationText?: string;
    declaredNetFloorAreaMm2?: number | null;
    declaredHeightMm?: number | null;
    declaredFinishCeilingHeightMm?: number | null;
    boundaryWindowIds?: string[] | null;
  } = {},
): Space {
  return {
    ...base(id, "IfcSpace", o),
    kind: "space",
    classificationText: o.classificationText ?? o.name ?? "",
    declaredNetFloorAreaMm2: o.declaredNetFloorAreaMm2 ?? null,
    declaredHeightMm: o.declaredHeightMm ?? null,
    declaredFinishCeilingHeightMm: o.declaredFinishCeilingHeightMm ?? null,
    boundaryWindowIds: o.boundaryWindowIds ?? null,
  };
}

export function makeDoor(id: number, o: Common & { declaredWidthMm?: number | null; declaredHeightMm?: number | null; isExternal?: boolean | null } = {}): Door {
  return {
    ...base(id, "IfcDoor", o),
    kind: "door",
    declaredWidthMm: o.declaredWidthMm ?? null,
    declaredHeightMm: o.declaredHeightMm ?? null,
    isExternal: o.isExternal ?? null,
  };
}

export function makeWindow(id: number, o: Common & { declaredWidthMm?: number | null; declaredHeightMm?: number | null } = {}): Window {
  return { ...base(id, "IfcWindow", o), kind: "window", declaredWidthMm: o.declaredWidthMm ?? null, declaredHeightMm: o.declaredHeightMm ?? null };
}

export function makeStairFlight(
  id: number,
  o: Common & { riserCount?: number | null; declaredRiserHeightMm?: number | null; declaredTreadLengthMm?: number | null } = {},
): StairFlight {
  return {
    ...base(id, "IfcStairFlight", o),
    kind: "stairFlight",
    riserCount: o.riserCount ?? null,
    declaredRiserHeightMm: o.declaredRiserHeightMm ?? null,
    declaredTreadLengthMm: o.declaredTreadLengthMm ?? null,
  };
}

export function makeWall(id: number, o: Common & { isExternal?: boolean | null } = {}): Wall {
  return { ...base(id, "IfcWall", o), kind: "wall", isExternal: o.isExternal ?? null };
}

/** Two triangles covering a plan rectangle, in the Slab.planTrianglesMm layout. */
export function rectangleTriangles(x: number, y: number, dx: number, dy: number): number[] {
  return [x, y, x + dx, y, x + dx, y + dy, x, y, x + dx, y + dy, x, y + dy];
}

/**
 * A slab. By default a FLOOR whose outline is the plan rectangle of its box (pass `planTrianglesMm` for any other shape,
 * or `predefinedType` to make a roof or landing, which carry no outline, as in the real parser).
 */
export function makeSlab(id: number, o: Common & { predefinedType?: string | null; planTrianglesMm?: number[] } = {}): Slab {
  const predefinedType = o.predefinedType === undefined ? "FLOOR" : o.predefinedType;
  const isFloor = predefinedType === "FLOOR" || predefinedType === "BASESLAB";
  return {
    ...base(id, "IfcSlab", o),
    kind: "slab",
    predefinedType,
    planTrianglesMm: o.planTrianglesMm ?? (isFloor && o.box ? rectangleTriangles(o.box.x, o.box.y, o.box.dx, o.box.dy) : []),
  };
}
