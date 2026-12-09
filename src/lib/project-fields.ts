/**
 * The "Project details" form, as data: which fields there are, how a typed value becomes a stored one, and how the file's
 * own plot values (Pset_SiteCommon) prefill it. Pure, so it is tested without a browser.
 *
 * People think in metres and square metres; the domain stores millimetres. The conversion happens here and nowhere else.
 */
import type { ProjectInfo } from "@/lib/domain/project";
import type { SiteDeclared } from "@/lib/domain/types";

export interface ProjectField {
  key: Exclude<keyof ProjectInfo, "plinthDatum" | "roomUses">;
  label: string;
  /** Shown after the input. */
  unit: string;
  /** stored = shown * scale */
  scale: number;
  min: number;
  max: number;
  help: string;
}

export const PROJECT_FIELDS: readonly ProjectField[] = [
  { key: "plotAreaMm2", label: "Plot area", unit: "m²", scale: 1e6, min: 1, max: 10_000_000, help: "From the 7/12 extract or the sanctioned layout. Needed for FSI and ground coverage." },
  { key: "permissibleFsi", label: "Permissible FSI", unit: "", scale: 1, min: 0.01, max: 20, help: "From your area statement: basic plus premium and TDR, as applicable." },
  { key: "heightLimitMm", label: "Extra height limit", unit: "m", scale: 1000, min: 1, max: 1000, help: "Optional. A stricter limit from outside the building rules, e.g. an airport (AAI) height NOC." },
  { key: "declaredHeightMm", label: "Building height", unit: "m", scale: 1000, min: 1, max: 1000, help: "Optional. As you measure it under the regulation; otherwise it is estimated from the 3D model." },
];

export const PLINTH_CLEARANCE_FIELD: ProjectField = {
  key: "plinthClearanceMm",
  label: "Plinth above reference level",
  unit: "m",
  scale: 1000,
  min: -100,
  max: 100,
  help: "Enter the difference from the survey or section. Use a negative value if the plinth is below the reference level.",
};

export type FieldInput = { ok: true; value: number | null } | { ok: false; error: string };

/** What the user typed, in display units. Empty means "not entered" (null), which is valid: rules then say what is missing. */
export function parseProjectField(text: string, field: ProjectField): FieldInput {
  const trimmed = text.trim().replace(/,/g, ".");
  if (trimmed === "") return { ok: true, value: null };
  const numberPattern = field.min < 0 ? /^[-+]?(\d+\.?\d*|\.\d+)$/ : /^\+?(\d+\.?\d*|\.\d+)$/;
  if (!numberPattern.test(trimmed)) return { ok: false, error: "Enter a number, or leave it empty." };
  const shown = Number(trimmed);
  if (shown < field.min || shown > field.max) {
    const unit = field.unit ? ` ${field.unit}` : "";
    return { ok: false, error: `Enter a value between ${field.min} and ${field.max.toLocaleString("en-US")}${unit}.` };
  }
  return { ok: true, value: Number((shown * field.scale).toPrecision(12)) };
}

/** A stored value as the user sees it ("" when not entered). */
export function displayProjectField(value: number | null, field: ProjectField): string {
  return value === null ? "" : String(Number((value / field.scale).toPrecision(10)));
}

/**
 * Fill the fields the user left empty with the plot values the IFC file declares, if any. What the user typed always wins.
 * Returns the labels of the fields that were filled, so the form can say where the numbers came from.
 */
export function prefillFromSite(project: ProjectInfo, site: SiteDeclared): { project: ProjectInfo; filled: string[] } {
  const fromSite: Partial<Record<keyof ProjectInfo, number | null>> = {
    plotAreaMm2: site.totalAreaMm2,
    permissibleFsi: site.floorAreaRatio,
    heightLimitMm: site.buildingHeightLimitMm,
  };
  const next = { ...project };
  const filled: string[] = [];
  for (const field of PROJECT_FIELDS) {
    const value = fromSite[field.key];
    if (next[field.key] === null && value !== null && value !== undefined) {
      next[field.key] = value;
      filled.push(field.label);
    }
  }
  return { project: next, filled };
}
