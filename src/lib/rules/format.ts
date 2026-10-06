/** Number formatting for violation messages: millimetres as whole numbers, areas in square metres (people think in m^2). */
export const formatMm = (mm: number): string => `${Math.round(mm).toLocaleString("en-US")} mm`;
export const formatArea = (mm2: number): string => `${(mm2 / 1_000_000).toFixed(2)} m²`;

/** A value in the unit a rule reports it in, for tables and details. */
export function formatValue(value: number, unit: "mm" | "mm2" | "ratio" | "count"): string {
  switch (unit) {
    case "mm":
      return formatMm(value);
    case "mm2":
      return formatArea(value);
    case "ratio":
      return `${(value * 100).toFixed(1)}%`;
    case "count":
      return String(Math.round(value));
  }
}

/** A measured value counts as failing only if it is below the minimum by more than rounding noise. */
const EPSILON = 1e-6;
export const isBelow = (measured: number, minimum: number): boolean => measured + EPSILON < minimum;

/** A measured value counts as exceeding a maximum only if it is above it by more than rounding noise. */
export const isAbove = (measured: number, maximum: number): boolean => measured - EPSILON > maximum;
