/**
 * Safe readers for the loosely-typed objects web-ifc returns for IFC attributes.
 *
 * web-ifc wraps every attribute: a string is { type: 1, value: "A101" }, a number { type: 4, value: 1.25 },
 * an enum { type: 3, value: "ELEMENT" }, an entity reference { type: 5, value: 6652 }, and an omitted ($) attribute is null.
 * These helpers turn that into plain TypeScript values, and return null for anything absent or of the wrong shape
 * ("never assume data exists"). `unknown` (not `any`) forces every caller to go through them.
 */

/** One IFC entity as returned by web-ifc `GetLine` (attributes by name). */
export type IfcLine = Record<string, unknown>;

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** The payload inside web-ifc's wrapper object; plain values pass through. */
export function unwrap(value: unknown): unknown {
  // `in` also sees getters on the prototype, which is how web-ifc exposes `value` on number wrappers.
  return isObject(value) && "value" in value ? value.value : value;
}

export function asString(value: unknown): string | null {
  const inner = unwrap(value);
  return typeof inner === "string" && inner.trim() !== "" ? inner : null;
}

export function asNumber(value: unknown): number | null {
  const inner = unwrap(value);
  return typeof inner === "number" && Number.isFinite(inner) ? inner : null;
}

export function asBoolean(value: unknown): boolean | null {
  const inner = unwrap(value);
  if (typeof inner === "boolean") return inner;
  if (typeof inner === "string") {
    const text = inner.replace(/\./g, "").toUpperCase(); // IFC enum style ".T."
    if (text === "T" || text === "TRUE") return true;
    if (text === "F" || text === "FALSE") return false;
  }
  return null;
}

/** express id of a referenced entity ({ type: 5, value: id }), or null. */
export function asRef(value: unknown): number | null {
  return isObject(value) && value.type === 5 && typeof value.value === "number" ? value.value : null;
}

export function asRefList(value: unknown): number[] {
  if (!Array.isArray(value)) return [];
  const ids: number[] = [];
  for (const item of value) {
    const id = asRef(item);
    if (id !== null) ids.push(id);
  }
  return ids;
}

/** The IFC measure type name of a wrapped value, e.g. "IFCLENGTHMEASURE", or null. */
export function measureName(value: unknown): string | null {
  return isObject(value) && typeof value.name === "string" ? value.name.toUpperCase() : null;
}

/**
 * Remove binary floating-point noise from a converted value: 2.01 m * 1000 gives 2009.9999999999989, which should read 2010.
 * Twelve significant digits keep every real-world precision and drop only the noise.
 */
export function tidy(value: number): number {
  return Number(value.toPrecision(12));
}
