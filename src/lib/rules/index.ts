/** Public surface of the rule engine, for the UI and for export. */
export { defaultRuleDefinitions, parseRuleConfig, RuleConfigError } from "./config";
export { runRules } from "./engine";
export type {
  ComplianceReport,
  ElementNote,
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
export { describeClause, describeSource, formatValue, friendlyType, limitWords } from "./format";
export { indexReport } from "./findings";
export { buildingSubject } from "./evaluators/whole-building";
export type { ElementFindings, ElementStatus, ReportIndex, RuleNote, SkippedNote } from "./findings";
export { displayUnit, formatWordList, fromDisplay, isNumericKind, parseNumberInput, parseWordList, toDisplay, withRuleEnabled, withRuleParam } from "./param-editing";
