/**
 * Whole-building figures measured from the model: ground level, height, floor area per storey, footprint.
 * The plot-level rules (height, FSI, ground coverage) and the "Building figures" table both read these.
 *
 * Pure: plain objects in, plain objects out. Everything is an ESTIMATE from geometry and is labelled as such; where a regulation
 * measures differently (it may exclude parapets from height, or stair wells from built-up area), the bias is stated in `basis`.
 */
import type { BuildingModel, Space, Storey } from "@/lib/domain/types";

/** How floor area was measured, chosen once for the whole model so storeys are never measured two different ways. */
export type AreaMethod = "slabs" | "rooms" | "none";

export interface StoreyArea {
  storeyId: string;
  storeyName: string;
  elevationMm: number | null;
  /** Below the ground storey (by elevation). Basements are left out of built-up area unless a rule asks for them. */
  belowGround: boolean;
  areaMm2: number;
}

export interface BuildingFigures {
  /** The storey taken as ground level: the one whose elevation is closest to 0. Null if no storey has an elevation. */
  groundStorey: Storey | null;
  /** Z of the ground floor in model coordinates (lowest wall, else lowest room, on the ground storey). Null if unknown. */
  groundLevelZ: number | null;
  /** Top of the building fabric minus ground level. Null if either is unknown. */
  heightMm: number | null;
  areaMethod: AreaMethod;
  storeyAreas: StoreyArea[];
  /** Area of the ground storey: what the building covers on the plot (upper-floor projections are not included). */
  footprintMm2: number | null;
}

export interface FigureOptions {
  /** Rooms whose name contains one of these are not floor area (only used when measuring from rooms). */
  roomExcludeKeywords: readonly string[];
}

export const DEFAULT_FIGURE_OPTIONS: FigureOptions = { roomExcludeKeywords: ["roof", "void", "shaft", "open to sky"] };

/** Slab types whose underside is a floor (the parser keeps an outline only for these). */
const FLOOR_TYPES = new Set(["FLOOR", "BASESLAB"]);

/** Plan cell size for measuring covered area (mm). Centre sampling: unbiased at edges, exact for grid-aligned rectangles. */
const CELL_MM = 50;
/** Upper bound on cells per storey; a very large storey is measured on a coarser grid instead of exhausting memory. */
const MAX_CELLS = 16_000_000;

export function computeBuildingFigures(model: BuildingModel, options: FigureOptions = DEFAULT_FIGURE_OPTIONS): BuildingFigures {
  const groundStorey = findGroundStorey(model.storeys);
  const groundLevelZ = groundStorey ? groundLevel(model, groundStorey.id) : null;
  const top = model.buildingBounds?.max.z ?? null;
  const heightMm = groundLevelZ !== null && top !== null && top > groundLevelZ ? top - groundLevelZ : null;

  const floorSlabs = model.slabs.filter((s) => s.predefinedType !== null && FLOOR_TYPES.has(s.predefinedType) && s.planTrianglesMm.length > 0);
  const areaMethod: AreaMethod = floorSlabs.length > 0 ? "slabs" : model.spaces.length > 0 ? "rooms" : "none";

  const storeyAreas: StoreyArea[] =
    areaMethod === "none"
      ? []
      : model.storeys.map((storey) => ({
          storeyId: storey.id,
          storeyName: storey.name,
          elevationMm: storey.elevationMm,
          belowGround: isBelow(storey, groundStorey),
          areaMm2:
            areaMethod === "slabs"
              ? coveredArea(floorSlabs.filter((s) => s.storeyId === storey.id).map((s) => s.planTrianglesMm))
              : roomArea(model.spaces.filter((s) => s.storeyId === storey.id), options.roomExcludeKeywords),
        }));

  const ground = groundStorey ? storeyAreas.find((a) => a.storeyId === groundStorey.id) : undefined;
  return { groundStorey, groundLevelZ, heightMm, areaMethod, storeyAreas, footprintMm2: ground ? ground.areaMm2 : null };
}

/** Built-up area: the storeys at or above ground, plus basements when asked. */
export function builtUpArea(figures: BuildingFigures, includeBasements: boolean): number {
  return figures.storeyAreas.filter((a) => includeBasements || !a.belowGround).reduce((sum, a) => sum + a.areaMm2, 0);
}

function findGroundStorey(storeys: readonly Storey[]): Storey | null {
  let best: Storey | null = null;
  for (const storey of storeys) {
    if (storey.elevationMm === null) continue;
    if (!best || Math.abs(storey.elevationMm) < Math.abs(best.elevationMm!)) best = storey;
  }
  return best;
}

function isBelow(storey: Storey, ground: Storey | null): boolean {
  return ground !== null && storey.elevationMm !== null && storey.elevationMm < ground.elevationMm!;
}

/**
 * Storey elevations are properties and may not match geometry coordinates (the sports hall sample is shifted by -6.4 m),
 * so ground level is taken from the geometry of the ground storey itself: the bottom of its walls, else of its rooms.
 */
function groundLevel(model: BuildingModel, storeyId: string): number | null {
  for (const elements of [model.walls, model.spaces]) {
    const zs = elements.filter((e) => e.storeyId === storeyId && e.bbox).map((e) => e.bbox!.min.z);
    if (zs.length > 0) return Math.min(...zs);
  }
  return null;
}

function roomArea(spaces: readonly Space[], excludeKeywords: readonly string[]): number {
  let sum = 0;
  for (const space of spaces) {
    const label = space.classificationText.toLowerCase();
    if (excludeKeywords.some((keyword) => label.includes(keyword.toLowerCase()))) continue;
    sum += space.declaredNetFloorAreaMm2 ?? space.geometryDims?.footprintAreaMm2 ?? 0;
  }
  return sum;
}

/**
 * Area covered by a set of plan triangles, overlaps counted once (a finish slab on a structural slab is one floor, not two).
 * Rasterises the triangles onto a grid and counts the cells whose centre lies inside any triangle.
 */
export function coveredArea(triangleSets: readonly (readonly number[])[]): number {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const t of triangleSets) {
    for (let i = 0; i < t.length; i += 2) {
      if (t[i] < minX) minX = t[i];
      if (t[i] > maxX) maxX = t[i];
      if (t[i + 1] < minY) minY = t[i + 1];
      if (t[i + 1] > maxY) maxY = t[i + 1];
    }
  }
  if (minX === Infinity) return 0;

  let cell = CELL_MM;
  while (Math.ceil((maxX - minX) / cell) * Math.ceil((maxY - minY) / cell) > MAX_CELLS) cell *= 2;
  const cols = Math.max(1, Math.ceil((maxX - minX) / cell));
  const rows = Math.max(1, Math.ceil((maxY - minY) / cell));
  const covered = new Uint8Array(cols * rows);
  let count = 0;

  for (const t of triangleSets) {
    for (let i = 0; i + 5 < t.length; i += 6) {
      const ax = t[i], ay = t[i + 1], bx = t[i + 2], by = t[i + 3], cx = t[i + 4], cy = t[i + 5];
      const doubleArea = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay);
      if (doubleArea === 0) continue; // degenerate
      const c0 = Math.max(0, Math.floor((Math.min(ax, bx, cx) - minX) / cell - 0.5));
      const c1 = Math.min(cols - 1, Math.ceil((Math.max(ax, bx, cx) - minX) / cell - 0.5));
      const r0 = Math.max(0, Math.floor((Math.min(ay, by, cy) - minY) / cell - 0.5));
      const r1 = Math.min(rows - 1, Math.ceil((Math.max(ay, by, cy) - minY) / cell - 0.5));
      const sign = doubleArea > 0 ? 1 : -1; // winding is not trusted
      for (let r = r0; r <= r1; r++) {
        const py = minY + (r + 0.5) * cell;
        for (let c = c0; c <= c1; c++) {
          const index = r * cols + c;
          if (covered[index]) continue;
          const px = minX + (c + 0.5) * cell;
          // A centre on an edge counts as inside, so the shared edge of two triangles leaves no gap; the bitmap counts it once.
          const w0 = sign * ((bx - ax) * (py - ay) - (by - ay) * (px - ax));
          const w1 = sign * ((cx - bx) * (py - by) - (cy - by) * (px - bx));
          const w2 = sign * ((ax - cx) * (py - cy) - (ay - cy) * (px - cx));
          if (w0 >= 0 && w1 >= 0 && w2 >= 0) {
            covered[index] = 1;
            count++;
          }
        }
      }
    }
  }
  return count * cell * cell;
}
