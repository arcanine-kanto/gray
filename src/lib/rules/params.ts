/**
 * Reading rule parameters safely. Parameters come from JSON (and later from text boxes in the UI), so they are untrusted:
 * a missing, mistyped or negative value must give a clear message naming the parameter, never a silent NaN.
 */
import type { RuleParams } from "./types";

/** A problem with a rule's parameters. The engine reports it on that rule only; other rules still run. */
export class RuleParamError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "RuleParamError";
  }
}

export function numberParam(params: RuleParams, key: string, options: { min?: number; max?: number } = {}): number {
  const value = params[key];
  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw new RuleParamError(`Parameter "${key}" must be a number.`);
  }
  if (options.min !== undefined && value < options.min) throw new RuleParamError(`Parameter "${key}" must be at least ${options.min} (got ${value}).`);
  if (options.max !== undefined && value > options.max) throw new RuleParamError(`Parameter "${key}" must be at most ${options.max} (got ${value}).`);
  return value;
}

export function booleanParam(params: RuleParams, key: string): boolean {
  const value = params[key];
  if (typeof value !== "boolean") throw new RuleParamError(`Parameter "${key}" must be true or false.`);
  return value;
}

/** A list of words, lower-cased and trimmed, with empty entries removed. */
export function wordListParam(params: RuleParams, key: string): string[] {
  const value = params[key];
  if (!Array.isArray(value) || value.some((item) => typeof item !== "string")) {
    throw new RuleParamError(`Parameter "${key}" must be a list of words.`);
  }
  return value.map((word) => word.trim().toLowerCase()).filter((word) => word !== "");
}
