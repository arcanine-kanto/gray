/**
 * Regroups a ComplianceReport BY ELEMENT. The report is organised by rule ("what did rule X find?");
 * the viewer and the details card need the opposite question: "what do the rules say about THIS element?".
 *
 * Pure: no UI, no three.js.
 */
import type { ComplianceReport, Violation } from "./types";

export type ElementStatus = "fail" | "pass";

export interface ElementFindings {
  elementId: string;
  /** "fail" if any rule reported a violation, otherwise "pass". Elements no rule evaluated have no entry at all. */
  status: ElementStatus;
  violations: Violation[];
  /** Rules that evaluated this element and found no problem. */
  passedRules: { ruleId: string; ruleName: string }[];
  /** True if any check of this element relied on the geometry fallback (an estimate, not a declared value). */
  estimated: boolean;
}

export interface RuleNote {
  ruleId: string;
  ruleName: string;
}

export type SkippedNote = RuleNote & { reason: string; elementName: string; needsProjectDetails: boolean };

export interface ReportIndex {
  /** Elements that at least one rule evaluated (pass or fail). */
  evaluated: Map<string, ElementFindings>;
  /** Elements a rule could not evaluate because data was missing, with the reason. */
  skipped: Map<string, SkippedNote[]>;
  /** Data-quality remarks about an element (how a value was obtained, what was not trusted). */
  notes: Map<string, (RuleNote & { message: string })[]>;
  /** Elements a rule does not apply to (e.g. a bathroom for the habitable-room rule). */
  notApplicable: Map<string, RuleNote[]>;
}

export function indexReport(report: ComplianceReport): ReportIndex {
  const evaluated = new Map<string, ElementFindings>();
  const skipped: ReportIndex["skipped"] = new Map();
  const notApplicable: ReportIndex["notApplicable"] = new Map();
  const notes: ReportIndex["notes"] = new Map();

  const entryFor = (elementId: string): ElementFindings => {
    let entry = evaluated.get(elementId);
    if (!entry) {
      entry = { elementId, status: "pass", violations: [], passedRules: [], estimated: false };
      evaluated.set(elementId, entry);
    }
    return entry;
  };
  const push = <T>(map: Map<string, T[]>, key: string, value: T) => map.set(key, [...(map.get(key) ?? []), value]);

  for (const result of report.results) {
    if (result.error !== null) continue; // a rule that could not run says nothing about any element
    const failing = new Set(result.violations.map((v) => v.elementId));
    const estimated = new Set(result.fallbackElementIds);
    for (const elementId of result.checkedElementIds) {
      const entry = entryFor(elementId);
      if (estimated.has(elementId)) entry.estimated = true;
      if (!failing.has(elementId)) entry.passedRules.push({ ruleId: result.ruleId, ruleName: result.ruleName });
    }
    for (const violation of result.violations) {
      const entry = entryFor(violation.elementId);
      entry.status = "fail";
      entry.violations.push(violation);
    }
    for (const item of result.skipped) {
      push(skipped, item.elementId, { ruleId: result.ruleId, ruleName: result.ruleName, reason: item.reason, elementName: item.elementName, needsProjectDetails: item.needsProjectDetails === true });
    }
    for (const note of result.notes) push(notes, note.elementId, { ruleId: result.ruleId, ruleName: result.ruleName, message: note.message });
    for (const elementId of result.notApplicableElementIds) push(notApplicable, elementId, { ruleId: result.ruleId, ruleName: result.ruleName });
  }
  return { evaluated, skipped, notes, notApplicable };
}
