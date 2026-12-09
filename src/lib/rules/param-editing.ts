/**
 * Pure helpers behind the "edit a threshold" UI: what to show for a stored value, how to read what the user typed, and immutable updates.
 *
 * Stored values are always in the model's units (mm, mm^2, a 0..1 ratio). People think in other units, so the UI shows
 * square metres and percentages, and these functions convert at that one boundary.
 */
import type { ParamMeta, RuleDefinition } from "./types";

type NumericKind = "mm" | "mm2" | "ratio" | "factor" | "count" | "number";

/** Multiply a stored value by this to get what the user sees. */
const DISPLAY_SCALE: Record<NumericKind, number> = { mm: 1, mm2: 1e-6, ratio: 100, factor: 1, count: 1, number: 1 };
const DISPLAY_UNIT: Record<NumericKind, string> = { mm: "mm", mm2: "m²", ratio: "%", factor: "", count: "", number: "" };

export const isNumericKind = (kind: ParamMeta["kind"]): kind is NumericKind => kind in DISPLAY_SCALE;

export const displayUnit = (kind: NumericKind): string => DISPLAY_UNIT[kind];

/** Trim binary noise (0.1 * 100 = 10.000000000000002) from a displayed number. */
const tidy = (value: number): number => Number(value.toPrecision(10));

export const toDisplay = (kind: NumericKind, stored: number): number => tidy(stored * DISPLAY_SCALE[kind]);
export const fromDisplay = (kind: NumericKind, shown: number): number => Number((shown / DISPLAY_SCALE[kind]).toPrecision(12));

export type NumberInput = { ok: true; value: number } | { ok: false; error: string };

/** Read a number typed by the user, in DISPLAY units, and check it against the parameter's limits. Returns the STORED value. */
export function parseNumberInput(text: string, meta: ParamMeta & { kind: NumericKind }): NumberInput {
  const trimmed = text.trim().replace(/,/g, "."); // a decimal comma is common in some locales
  if (trimmed === "" || !/^[-+]?(\d+\.?\d*|\.\d+)$/.test(trimmed)) return { ok: false, error: "Enter a number." };
  const shown = Number(trimmed);
  const scale = DISPLAY_SCALE[meta.kind];
  const min = meta.min === undefined ? undefined : toDisplay(meta.kind, meta.min);
  const max = meta.max === undefined ? undefined : toDisplay(meta.kind, meta.max);
  const unit = DISPLAY_UNIT[meta.kind] ? ` ${DISPLAY_UNIT[meta.kind]}` : "";
  if ((min !== undefined && shown < min - 1e-9 / scale) || (max !== undefined && shown > max + 1e-9 / scale)) {
    const range = min !== undefined && max !== undefined ? `between ${min} and ${max}${unit}` : min !== undefined ? `at least ${min}${unit}` : `at most ${max}${unit}`;
    return { ok: false, error: `Enter a value ${range}.` };
  }
  return { ok: true, value: fromDisplay(meta.kind, shown) };
}

/** "Bedroom, living ,dining" -> ["bedroom", "living", "dining"]. Lower-cased, trimmed, empties and repeats removed. */
export function parseWordList(text: string): string[] {
  return [...new Set(text.split(/[,\n]/).map((word) => word.trim().toLowerCase()).filter((word) => word !== ""))];
}

export const formatWordList = (words: readonly string[]): string => words.join(", ");

/** A copy of `rules` with one rule switched on or off. The input is not modified. */
export function withRuleEnabled(rules: readonly RuleDefinition[], ruleId: string, enabled: boolean): RuleDefinition[] {
  return rules.map((rule) => (rule.id === ruleId ? { ...rule, enabled } : rule));
}

/** A copy of `rules` with one parameter of one rule changed. The input is not modified. */
export function withRuleParam(rules: readonly RuleDefinition[], ruleId: string, key: string, value: RuleDefinition["params"][string]): RuleDefinition[] {
  return rules.map((rule) => (rule.id === ruleId ? { ...rule, params: { ...rule.params, [key]: value } } : rule));
}
