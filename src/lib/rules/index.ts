/** Public surface of the rule engine, for the UI and for export. */
export { defaultRuleDefinitions, parseRuleConfig, RuleConfigError } from "./config";
export { runRules } from "./engine";
export type {
  ComplianceReport,
  Finding,
  ParamMeta,
  ParamValue,
  RuleCategory,
  RuleDefinition,
  RuleEvaluator,
  RuleOutcome,
  RuleParams,
  RuleResult,
  Severity,
  SkippedElement,
  Unit,
  ValueSource,
  Violation,
} from "./types";
