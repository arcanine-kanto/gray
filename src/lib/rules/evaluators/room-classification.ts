/**
 * Deciding whether a room is "habitable", shared by every rule that applies to habitable rooms.
 *
 * IFC does not say which rooms are habitable, so we read the room's label (Name + LongName + ObjectType) against two keyword lists
 * that are part of the rule's data:
 *   - a label containing an EXCLUDE keyword is never judged (bathroom, corridor, roof...). Exclusion wins.
 *   - else a label containing a HABITABLE keyword is judged.
 *   - else we do not know what the room is, so we do not judge it ("unrecognised").
 *   - an empty label cannot be classified at all ("unnamed": missing data).
 */
export type RoomClass = { kind: "habitable"; keyword: string } | { kind: "excluded" } | { kind: "unrecognised" } | { kind: "unnamed" };

const firstMatch = (text: string, keywords: readonly string[]): string | null => keywords.find((keyword) => text.includes(keyword)) ?? null;

/** `habitableKeywords` and `excludeKeywords` must already be lower-case (wordListParam does that). */
export function classifyRoom(label: string, habitableKeywords: readonly string[], excludeKeywords: readonly string[]): RoomClass {
  const text = label.trim().toLowerCase();
  if (text === "") return { kind: "unnamed" };
  if (firstMatch(text, excludeKeywords) !== null) return { kind: "excluded" };
  const keyword = firstMatch(text, habitableKeywords);
  return keyword === null ? { kind: "unrecognised" } : { kind: "habitable", keyword };
}
