/**
 * The rule engine: runs every ENABLED rule over a building model and collects the results.
 *
 * A pure function: it does not read the clock (the caller passes `generatedAt`), keeps no state between calls, and does not
 * modify the model or the rules. One failing rule (bad parameter, unknown evaluator, unexpected bug) is reported on that rule's
 * result and never stops the others.
 */
import { EMPTY_PROJECT, type ProjectInfo } from "@/lib/domain/project";
import type { BuildingModel } from "@/lib/domain/types";
import { RuleParamError } from "./params";
import { getEvaluator } from "./registry";
import type { ComplianceReport, RuleDefinition, RuleResult, Violation } from "./types";

function failedResult(rule: RuleDefinition, error: string): RuleResult {
  return {
    ruleId: rule.id,
    ruleName: rule.name,
    checkedElementIds: [],
    fallbackElementIds: [],
    notApplicableElementIds: [],
    violations: [],
    skipped: [],
    notes: [],
    error,
  };
}

function runOne(model: BuildingModel, rule: RuleDefinition, project: ProjectInfo): RuleResult {
  const evaluator = getEvaluator(rule.evaluatorId);
  if (!evaluator) return failedResult(rule, `Unknown evaluator "${rule.evaluatorId}".`);
  try {
    const outcome = evaluator(model, rule.params, project);
    const violations: Violation[] = outcome.findings.map((finding) => ({
      ...finding,
      ruleId: rule.id,
      ruleName: rule.name,
      clauseRef: rule.clauseRef,
      severity: rule.severity,
    }));
    return {
      ruleId: rule.id,
      ruleName: rule.name,
      checkedElementIds: outcome.checkedElementIds,
      fallbackElementIds: outcome.fallbackElementIds,
      notApplicableElementIds: outcome.notApplicableElementIds,
      violations,
      skipped: outcome.skipped,
      notes: outcome.notes,
      error: null,
    };
  } catch (error) {
    // A RuleParamError message is written for the user. Anything else is a bug in a rule: say so, but keep going.
    const message = error instanceof RuleParamError ? error.message : `The rule failed unexpectedly (${error instanceof Error ? error.message : String(error)}).`;
    return failedResult(rule, message);
  }
}

/** `project`: what the user entered under Project details. Left out, nothing is entered, and plot-level rules report "could not check". */
export function runRules(model: BuildingModel, rules: readonly RuleDefinition[], generatedAt: string, project: ProjectInfo = EMPTY_PROJECT): ComplianceReport {
  const results = rules.filter((rule) => rule.enabled).map((rule) => runOne(model, rule, project));
  const violations = results.flatMap((result) => result.violations);
  const checked = new Set(results.flatMap((result) => result.checkedElementIds));
  return {
    modelFileName: model.fileName,
    generatedAt,
    project,
    results,
    violations,
    summary: {
      rulesRun: results.length,
      rulesWithErrors: results.filter((result) => result.error !== null).length,
      elementsChecked: checked.size,
      violations: violations.length,
      skipped: results.reduce((sum, result) => sum + result.skipped.length, 0),
      notApplicable: results.reduce((sum, result) => sum + result.notApplicableElementIds.length, 0),
    },
  };
}
