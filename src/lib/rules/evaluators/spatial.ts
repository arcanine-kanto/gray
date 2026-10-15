/** Position tests on bounding boxes, for rules that must find which elements sit near a room. Pure geometry on plain numbers. */
import type { Box3, Space, Window } from "@/lib/domain/types";

const overlap = (minA: number, maxA: number, minB: number, maxB: number) => maxA >= minB && minA <= maxB;

/** True if the boxes overlap in plan (X and Y) when box `a` is grown by `toleranceMm` on every side, and overlap in height. */
export function overlapsNear(a: Box3, b: Box3, toleranceMm: number): boolean {
  return (
    overlap(a.min.x - toleranceMm, a.max.x + toleranceMm, b.min.x, b.max.x) &&
    overlap(a.min.y - toleranceMm, a.max.y + toleranceMm, b.min.y, b.max.y) &&
    overlap(a.min.z, a.max.z, b.min.z, b.max.z)
  );
}

/**
 * Windows that sit in or against a room: same storey (when known), overlapping the room's height, and overlapping its plan outline
 * once grown by `toleranceMm` (a window sits in the wall, which is outside the room's own volume).
 * Honest limit: a bounding box is coarser than the room's real outline, so on L-shaped rooms a neighbour's window may be included.
 */
export function windowsNearSpace(space: Space, windows: readonly Window[], toleranceMm: number): Window[] {
  const room = space.bbox;
  if (!room) return [];
  return windows.filter((window) => {
    if (!window.bbox) return false;
    if (space.storeyId !== null && window.storeyId !== null && space.storeyId !== window.storeyId) return false;
    return overlapsNear(room, window.bbox, toleranceMm);
  });
}
