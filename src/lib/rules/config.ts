/**
 * Loading rule definitions from JSON. The JSON is untrusted input (it will be edited in the UI), so it is validated
 * field by field and ALL problems are reported together, each naming the rule and the field.
 */
import rawConfig from "./rules.config.json";
import type { ParamMeta, ParamValue, RuleCategory, RuleDefinition, Severity } from "./types";

export class RuleConfigError extends Error {
  constructor(readonly problems: string[]) {
    super(`Invalid rule configuration:\n- ${problems.join("\n- ")}`);
    this.name = "RuleConfigError";
  }
}

const SEVERITIES: readonly Severity[] = ["error", "warning", "info"];
const CATEGORIES: readonly RuleCategory[] = ["egress", "room-size", "height", "stairs", "light-ventilation", "fire-life-safety", "planning"];
const STANDARDS = ["UDCPR 2020", "NBC 2016"] as const;
const META_KINDS = ["mm", "mm2", "ratio", "factor", "count", "number", "boolean", "text-list"] as const;

type Json = Record<string, unknown>;
const isObject = (value: unknown): value is Json => typeof value === "object" && value !== null && !Array.isArray(value);

function isParamValue(value: unknown): value is ParamValue {
  return (
    typeof value === "boolean" ||
    typeof value === "string" ||
    (typeof value === "number" && Number.isFinite(value)) ||
    (Array.isArray(value) && value.every((item) => typeof item === "string"))
  );
}

/** Validate untrusted data and return typed rule definitions, or throw a RuleConfigError listing every problem. */
export function parseRuleConfig(raw: unknown): RuleDefinition[] {
  const problems: string[] = [];
  if (!isObject(raw) || !Array.isArray(raw.rules)) throw new RuleConfigError(['Top level must be an object with a "rules" array.']);

  const seen = new Set<string>();
  const rules: RuleDefinition[] = [];

  raw.rules.forEach((entry, index) => {
    if (!isObject(entry)) {
      problems.push(`rules[${index}] is not an object.`);
      return;
    }
    const label = typeof entry.id === "string" && entry.id !== "" ? `Rule "${entry.id}"` : `rules[${index}]`;
    const before = problems.length;
    const text = (key: string): string => {
      const value = entry[key];
      if (typeof value !== "string" || value.trim() === "") {
        problems.push(`${label}: "${key}" must be a non-empty string.`);
        return "";
      }
      return value;
    };
    const oneOf = <T extends string>(key: string, allowed: readonly T[]): T => {
      const value = entry[key];
      if (typeof value !== "string" || !allowed.includes(value as T)) {
        problems.push(`${label}: "${key}" must be one of ${allowed.join(", ")}.`);
        return allowed[0];
      }
      return value as T;
    };
    const flag = (key: string): boolean => {
      if (typeof entry[key] !== "boolean") {
        problems.push(`${label}: "${key}" must be true or false.`);
        return false;
      }
      return entry[key] as boolean;
    };

    const id = text("id");
    if (id !== "" && seen.has(id)) problems.push(`${label}: duplicate id.`);
    seen.add(id);

    const params: Record<string, ParamValue> = {};
    if (!isObject(entry.params)) problems.push(`${label}: "params" must be an object.`);
    else {
      for (const [key, value] of Object.entries(entry.params)) {
        if (isParamValue(value)) params[key] = value;
        else problems.push(`${label}: param "${key}" must be a number, text, true/false, or a list of text.`);
      }
    }

    const paramMeta: ParamMeta[] = [];
    if (!Array.isArray(entry.paramMeta)) problems.push(`${label}: "paramMeta" must be an array.`);
    else {
      entry.paramMeta.forEach((meta, metaIndex) => {
        if (!isObject(meta) || typeof meta.key !== "string" || typeof meta.label !== "string" || !META_KINDS.includes(meta.kind as never)) {
          problems.push(`${label}: paramMeta[${metaIndex}] needs a text "key", a text "label" and a valid "kind".`);
        } else if (!(meta.key in params)) {
          problems.push(`${label}: paramMeta[${metaIndex}] describes "${meta.key}", which is not in "params".`);
        } else {
          paramMeta.push(meta as unknown as ParamMeta);
        }
      });
    }

    const rule: RuleDefinition = {
      id,
      name: text("name"),
      description: text("description"),
      category: oneOf("category", CATEGORIES),
      standard: oneOf("standard", STANDARDS),
      clauseRef: text("clauseRef"),
      verified: flag("verified"),
      severity: oneOf("severity", SEVERITIES),
      enabled: flag("enabled"),
      params,
      paramMeta,
      evaluatorId: text("evaluatorId"),
    };
    if (problems.length === before) rules.push(rule);
  });

  if (problems.length > 0) throw new RuleConfigError(problems);
  return rules;
}

/** The shipped rules. A fresh deep copy each call, so a caller editing thresholds can never alter the defaults. */
export function defaultRuleDefinitions(): RuleDefinition[] {
  return parseRuleConfig(structuredClone(rawConfig));
}
