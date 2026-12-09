/** Number formatting for violation messages: millimetres as whole numbers, areas in square metres (people think in m^2). */
export const formatMm = (mm: number): string => `${Math.round(mm).toLocaleString("en-US")} mm`;
export const formatArea = (mm2: number): string => `${(mm2 / 1_000_000).toFixed(2)} m²`;

/** A value in the unit a rule reports it in, for tables and details. */
export function formatValue(value: number, unit: "mm" | "mm2" | "ratio" | "factor" | "count"): string {
  switch (unit) {
    case "mm":
      return formatMm(value);
    case "mm2":
      return formatArea(value);
    case "ratio":
      return `${(value * 100).toFixed(1)}%`;
    case "factor":
      return value.toFixed(2);
    case "count":
      return String(Math.round(value));
  }
}

/** A measured value counts as failing only if it is below the minimum by more than rounding noise. */
const EPSILON = 1e-6;
export const isBelow = (measured: number, minimum: number): boolean => measured + EPSILON < minimum;

/** A measured value counts as exceeding a maximum only if it is above it by more than rounding noise. */
export const isAbove = (measured: number, maximum: number): boolean => measured - EPSILON > maximum;

/** Where a value came from, in words: a short badge, a sentence for details, and the CSV wording (kept stable for spreadsheets). */
export function describeSource(source: "ifc" | "geometry" | "user"): { badge: string; sentence: string; csv: string } {
  switch (source) {
    case "ifc":
      return { badge: "From file", sentence: "Value is written in the IFC file.", csv: "IFC" };
    case "geometry":
      return { badge: "Estimated", sentence: "Estimated from the 3D model, not read from the IFC file.", csv: "estimated from geometry" };
    case "user":
      return { badge: "Entered", sentence: "Entered under Project details.", csv: "entered by user" };
  }
}

/** "at least" / "at most": how a limit reads in a sentence. */
export const limitWords = (comparison: "min" | "max"): string => (comparison === "min" ? "at least" : "at most");

/** "IfcStairFlight" -> "Stair flight", "IfcDoor" -> "Door". Falls back to the input when it is not an Ifc name. */
export function friendlyType(ifcType: string): string {
  const words = ifcType.replace(/^Ifc/i, "").replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase();
  return words ? words.charAt(0).toUpperCase() + words.slice(1) : ifcType;
}

/** A clause reference in plain words: a placeholder ("TODO: verify ...") is said to be unchecked instead of shown as raw text. */
export function describeClause(clauseRef: string): { placeholder: boolean; text: string } {
  return /^\s*TODO\b/i.test(clauseRef)
    ? { placeholder: true, text: "Not yet checked against the regulation (placeholder)." }
    : { placeholder: false, text: clauseRef };
}
