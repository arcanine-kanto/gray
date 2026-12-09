/**
 * How the results are PRESENTED: the headline above the table and the grouping inside it. Pure, so it is tested without a browser.
 * The engine's report is organised for correctness; this turns it into what a reader scans first: how many problems, where, and what to do next.
 */
import type { ComplianceReport, Violation } from "@/lib/rules";

export interface ViolationGroup {
  ruleId: string;
  ruleName: string;
  /** A plot rule's group (height, FSI, coverage): about the building as a whole, so its rows have no pin. */
  wholeBuilding: boolean;
  violations: Violation[];
}

/** Consecutive violations of the same rule become one group. Expects the table order (orderForTable): whole-building first, then by rule. */
export function groupViolations(ordered: readonly Violation[], wholeBuildingId: string): ViolationGroup[] {
  const groups: ViolationGroup[] = [];
  for (const violation of ordered) {
    const wholeBuilding = violation.elementId === wholeBuildingId;
    const last = groups[groups.length - 1];
    if (last && last.ruleId === violation.ruleId && last.wholeBuilding === wholeBuilding) last.violations.push(violation);
    else groups.push({ ruleId: violation.ruleId, ruleName: violation.ruleName, wholeBuilding, violations: [violation] });
  }
  return groups;
}

export interface ResultsHeadline {
  violations: number;
  /** Distinct elements with at least one violation, not counting the building as a whole. */
  failingElements: number;
  /** Plot rules (height, FSI, coverage) the building fails. */
  failingBuildingRules: string[];
  /** Rules that could not run for want of a Project details entry: the reader's next step. */
  needsProjectDetails: { ruleName: string; reason: string }[];
  couldNotCheck: number;
}

export function resultsHeadline(report: ComplianceReport, wholeBuildingId: string): ResultsHeadline {
  const elementIds = new Set(report.violations.filter((v) => v.elementId !== wholeBuildingId).map((v) => v.elementId));
  const needs = report.results.flatMap((r) => r.skipped.filter((s) => s.needsProjectDetails).map((s) => ({ ruleName: r.ruleName, reason: s.reason })));
  return {
    violations: report.summary.violations,
    failingElements: elementIds.size,
    failingBuildingRules: [...new Set(report.violations.filter((v) => v.elementId === wholeBuildingId).map((v) => v.ruleName))],
    needsProjectDetails: needs,
    couldNotCheck: report.summary.skipped - needs.length,
  };
}

/** "4 violations in 3 elements, and the building fails FSI": the one sentence a reader needs first. */
export function headlineSentence(h: ResultsHeadline): string {
  if (h.violations === 0) return "No violations found by the rules that could run.";
  const parts: string[] = [];
  const elementViolations = h.violations - h.failingBuildingRules.length;
  if (h.failingElements > 0) {
    parts.push(`${plural(elementViolations, "violation")} in ${plural(h.failingElements, "element")}`);
  }
  if (h.failingBuildingRules.length > 0) parts.push(`the building as a whole fails ${joinAnd(h.failingBuildingRules)}`);
  const sentence = parts.join(", and ");
  return sentence.charAt(0).toUpperCase() + sentence.slice(1) + ".";
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
const joinAnd = (words: readonly string[]) => (words.length <= 1 ? (words[0] ?? "") : `${words.slice(0, -1).join(", ")} and ${words[words.length - 1]}`);
