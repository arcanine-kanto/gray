/** Pure helpers for the viewer's batched meshes (no three.js, so they can be unit-tested directly). */

/** True if two member lists are identical, so a batch whose members did not change need not be rebuilt. */
export function sameMembers(a: readonly number[], b: readonly number[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

/**
 * Which member of a merged mesh owns triangle `face`.
 * `triStarts[k]` is the first triangle of member k; the last entry is the total (not a member). A member with no triangles has the same
 * start as the next one, so the answer is the LAST member whose start is at or before `face`: found by binary search.
 */
export function memberOfTriangle(triStarts: Uint32Array, face: number): number {
  let low = 0;
  let high = triStarts.length - 2;
  while (low < high) {
    const mid = (low + high + 1) >> 1;
    if (triStarts[mid] <= face) low = mid;
    else high = mid - 1;
  }
  return low;
}
