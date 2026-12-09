/**
 * Shared domain types. Plain data only: no web-ifc, three.js or React imports (enforced by lint).
 *
 * Conventions used everywhere downstream of the parser:
 *  - lengths are millimetres, areas are square millimetres
 *  - coordinates use IFC's own axes: X east, Y north, Z up (the parser undoes web-ifc's Y-up output, see lib/ifc/geometry.ts)
 *  - a value the IFC file does not provide is `null`. We never guess or default it: rules decide what to do
 *    (use a geometry fallback, or report the element as "skipped").
 */

export type Mm = number;
export type Mm2 = number;

export interface Vec3 {
  x: Mm;
  y: Mm;
  z: Mm;
}

export interface Box3 {
  min: Vec3;
  max: Vec3;
}

/** Everything the viewer needs to draw one IFC element. Typed arrays can be transferred to/from a Web Worker without copying. */
export interface ElementMesh {
  /** Same id as the element in the normalized building model (String(expressId)). */
  elementId: string;
  /** web-ifc handle. */
  expressId: number;
  /** e.g. "IfcWall". Handy for the viewer and for summaries. */
  ifcType: string;
  /** xyz triplets in millimetres (IFC axes, Z up). */
  positions: Float32Array;
  /** Triangle vertex indices into `positions`. */
  indices: Uint32Array;
  /** IFC surface colour, RGBA, each 0..1. Taken from the placed geometry with the most triangles. */
  color: [number, number, number, number];
}

/**
 * Sizes measured from an element's mesh, used as a FALLBACK when the IFC file does not declare a value.
 * Width/depth are measured in the element's own plan orientation (smallest enclosing rectangle in plan),
 * so a door rotated 30 degrees still reports its true leaf width rather than its axis-aligned extent.
 */
export interface GeometryDims {
  /** Longer side of the smallest plan rectangle enclosing the element. */
  widthMm: Mm;
  /** Shorter side of that rectangle (thickness for a door or wall). */
  depthMm: Mm;
  /** Vertical extent (max Z minus min Z). */
  heightMm: Mm;
  /**
   * Area of the element's horizontal bottom faces projected to plan: the floor area of a room, the footprint of a slab.
   * Exact for extruded shapes with a flat bottom; null if no flat bottom face exists.
   */
  footprintAreaMm2: Mm2 | null;
}

export interface ElementBase {
  /** Unique within this model: String(expressId). */
  id: string;
  /** web-ifc handle. */
  expressId: number;
  /** IFC GlobalId, for reports. May be "" in a broken file. */
  ifcGlobalId: string;
  /** The IFC Name, or "<IfcType> #<expressId>" when absent. */
  name: string;
  /** e.g. "IfcDoor". */
  ifcType: string;
  /** Id of the IfcBuildingStorey this element belongs to (directly or via its parents), or null. */
  storeyId: string | null;
  /** Axis-aligned bounds from the mesh; null if the element has no geometry. */
  bbox: Box3 | null;
  geometryDims: GeometryDims | null;
}

export interface Storey extends ElementBase {
  kind: "storey";
  /** IfcBuildingStorey.Elevation. Property-based: not comparable with (origin-shifted) geometry coordinates. */
  elevationMm: Mm | null;
}

export interface Space extends ElementBase {
  kind: "space";
  /** Name, LongName and ObjectType joined, e.g. "A101 Foyer". Used to decide whether a room is habitable. */
  classificationText: string;
  /** IFC long name when present, used to group spaces with the same room label. */
  roomUseLabel?: string;
  /** Quantity "NetFloorArea" (Qto_SpaceBaseQuantities or BaseQuantities). */
  declaredNetFloorAreaMm2: Mm2 | null;
  /** Quantity "Height" (gross room height). */
  declaredHeightMm: Mm | null;
  /** Quantity "FinishCeilingHeight" (floor finish to ceiling finish: the closest thing to a clear height). */
  declaredFinishCeilingHeightMm: Mm | null;
  /**
   * Ids of windows bounding this space via IfcRelSpaceBoundary.
   * null = the file has no space boundaries for this space (so the link is unknown); [] = it has boundaries but no window among them.
   */
  boundaryWindowIds: string[] | null;
}

export interface Door extends ElementBase {
  kind: "door";
  /** IfcDoor.OverallWidth. */
  declaredWidthMm: Mm | null;
  /** IfcDoor.OverallHeight. */
  declaredHeightMm: Mm | null;
  /** Pset_DoorCommon.IsExternal. */
  isExternal: boolean | null;
}

export interface Window extends ElementBase {
  kind: "window";
  /** IfcWindow.OverallWidth. */
  declaredWidthMm: Mm | null;
  /** IfcWindow.OverallHeight. */
  declaredHeightMm: Mm | null;
}

export interface StairFlight extends ElementBase {
  kind: "stairFlight";
  /** IfcStairFlight.NumberOfRiser (IFC2x3) / NumberOfRisers (IFC4). */
  riserCount: number | null;
  /** IfcStairFlight.RiserHeight. Verify against geometry: some exporters write wrong values (see docs/PHASE-3-REPORT.md). */
  declaredRiserHeightMm: Mm | null;
  /** IfcStairFlight.TreadLength. */
  declaredTreadLengthMm: Mm | null;
}

export interface Wall extends ElementBase {
  kind: "wall";
  /** Pset_WallCommon.IsExternal. */
  isExternal: boolean | null;
}

export interface Slab extends ElementBase {
  kind: "slab";
  /** IfcSlab.PredefinedType, e.g. "FLOOR", "BASESLAB", "ROOF", "LANDING"; null if absent or NOTDEFINED. */
  predefinedType: string | null;
  /**
   * The slab's underside in plan: flat triangles as x1,y1,x2,y2,x3,y3 (mm), from the faces on the slab's lowest plane.
   * Kept so floor area can be measured as the area the slabs of a storey COVER (overlaps counted once): exporters often add a
   * separate finish-layer slab on top of the structural one, and summing their areas would count the floor twice.
   */
  planTrianglesMm: number[];
}

/** The IfcBuilding: what whole-building results (height, FSI, coverage) are reported against. It has no mesh of its own. */
export interface BuildingInfo {
  id: string;
  ifcGlobalId: string;
  name: string;
}

/** Plot values the file declares in Pset_SiteCommon. Rare in practice (1 of our 5 samples); the user's entries win. */
export interface SiteDeclared {
  totalAreaMm2: Mm2 | null;
  floorAreaRatio: number | null;
  buildingHeightLimitMm: Mm | null;
}

export interface BuildingModel {
  fileName: string;
  /** e.g. "IFC2X3", "IFC4", "IFC4X3_ADD2". */
  ifcSchema: string;
  projectName: string;
  units: {
    /** How many millimetres one project length unit is. 1 for a file declared in mm, 304.8 for feet. */
    lengthToMm: number;
    /** How many square millimetres one project area unit is. */
    areaToMm2: number;
    /** True if the file declares no length unit and the IFC default (metres) was applied. */
    lengthAssumed: boolean;
  };
  storeys: Storey[];
  spaces: Space[];
  doors: Door[];
  windows: Window[];
  stairFlights: StairFlight[];
  walls: Wall[];
  slabs: Slab[];
  /** The first IfcBuilding, or null if the file has none. */
  building: BuildingInfo | null;
  /**
   * Bounds of every element that belongs to a storey (rooms and openings excluded), in the same coordinates as element bboxes.
   * Site-level objects (terrain, trees) are not on a storey, so they do not inflate the building's height. Null if nothing qualifies.
   */
  buildingBounds: Box3 | null;
  site: SiteDeclared;
}

/** One tracked field: how many elements of the entity lacked it. */
export interface MissingField {
  /** e.g. "IfcDoor". */
  entity: string;
  /** e.g. "OverallWidth", or "geometry". */
  field: string;
  missing: number;
  total: number;
}

/** What was found and what was missing when extracting the building model. Shown in the UI and in docs/PHASE-3-REPORT.md. */
export interface ExtractionReport {
  /** Number of extracted elements per entity, e.g. { IfcDoor: 14 }. */
  counts: Record<string, number>;
  missing: MissingField[];
  /** Human-readable observations: assumptions made, suspicious values, absent entity types. */
  notes: string[];
}
