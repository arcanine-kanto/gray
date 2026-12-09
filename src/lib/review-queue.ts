import type { ElementInfo } from "./element-index";
import { describeClause, describeSource, formatValue, limitWords } from "./rules/format";
import type { ComplianceReport, RuleDefinition } from "./rules/types";

export const ACTION_LABELS = {
  fix: "Fix",
  verify: "Verify on drawing",
  missing: "Missing input",
} as const;

export type ReviewAction = keyof typeof ACTION_LABELS;

export interface ReviewItem {
  action: ReviewAction;
  rule: string;
  elementId: string | null;
  element: string;
  where: string;
  clause: string;
  evidence: string;
  instruction: string;
  open?: "rooms" | "project";
}

export function reviewItems(report: ComplianceReport, rules: readonly RuleDefinition[], info: ReadonlyMap<string, ElementInfo>): ReviewItem[] {
  const definitions = new Map(rules.map((rule) => [rule.id, rule]));
  const items: ReviewItem[] = [];

  for (const result of report.results) {
    const definition = definitions.get(result.ruleId);
    const clause = describeClause(definition?.clauseRef ?? "TODO").text;
    for (const finding of result.violations) {
      const element = info.get(finding.elementId);
      const action = definition?.verified && finding.severity === "error" && finding.valueSource !== "geometry" ? "fix" : "verify";
      items.push({
        action,
        rule: result.ruleName,
        elementId: finding.elementId,
        element: element?.label ?? finding.elementName,
        where: element?.where ?? "",
        clause,
        evidence: `Found ${formatValue(finding.measured, finding.unit)} · Needs ${limitWords(finding.comparison)} ${formatValue(finding.required, finding.unit)} · ${describeSource(finding.valueSource).badge}`,
        instruction: action === "fix" ? `Correct the shortfall and rerun the check. ${finding.message}` : finding.message,
      });
    }
    for (const skipped of result.skipped) {
      const element = info.get(skipped.elementId);
      items.push({
        action: "missing",
        rule: result.ruleName,
        elementId: skipped.elementId,
        element: element?.label ?? skipped.elementName,
        where: element?.where ?? "",
        clause,
        evidence: "Check pending",
        instruction: skipped.reason,
        open: skipped.needsRoomUse ? "rooms" : skipped.needsProjectDetails ? "project" : undefined,
      });
    }
    if (result.error) {
      items.push({
        action: "missing", rule: result.ruleName, elementId: null, element: "Rule settings", where: "", clause,
        evidence: "Rule could not run", instruction: result.error,
      });
    }
  }
  const order: Record<ReviewAction, number> = { fix: 0, verify: 1, missing: 2 };
  return items.sort((a, b) => order[a.action] - order[b.action]);
}
