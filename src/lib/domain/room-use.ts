import type { Space } from "./types";

export const ROOM_USE_LABELS = {
  kitchen: "Kitchen",
  bath: "Independent bath",
  wc: "Independent WC",
  combined: "Bath + WC",
  other: "Other room",
} as const;

export type RoomUse = keyof typeof ROOM_USE_LABELS;
export type RoomUses = Partial<Record<string, RoomUse>>;
type DetectedUse = RoomUse | "ambiguous" | "unknown";

function normalizeLabel(text: string): string {
  return text.toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, " ").trim();
}

export function detectedRoomUse(space: Space): DetectedUse {
  const label = normalizeLabel(space.classificationText);
  const has = (phrase: string) => ` ${label} `.includes(` ${phrase} `);
  const bath = ["bath", "bathroom", "bath room", "shower"].some(has);
  const wc = ["wc", "w c", "water closet"].some(has);
  const toilet = has("toilet");
  if (bath && (wc || toilet || has("combined"))) return "combined";
  if (bath && ["independent", "separate", "only"].some(has)) return "bath";
  if (wc) return "wc";
  if (bath || toilet || has("washroom")) return "ambiguous";
  if (has("kitchen")) return "kitchen";
  if (!label || /^(?:room |space )?[a-z]{0,3}\s*\d+[a-z]?$/.test(label)) return "unknown";
  return "other";
}

export function roomGroupName(space: Space): string {
  return normalizeLabel(space.roomUseLabel ?? space.name);
}
