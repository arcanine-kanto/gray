/**
 * JSON export: the whole check in one self-describing file, so a result can be reviewed or re-created later.
 * It contains the rules as they were WHEN THE CHECK RAN (including thresholds edited in the UI and rules switched off), because a list of
 * violations means nothing without the thresholds that produced it.
 *
 * Lists of passing / not-applicable element ids are reduced to counts: they can run to tens of thousands of entries and add nothing a reader needs.
 */
import type { BuildingModel, ExtractionReport } from "@/lib/domain/types";
import type { ComplianceReport, RuleDefinition } from "@/lib/rules/types";

export const REPORT_FORMAT_VERSION = 1;

export const PLACEHOLDER_DISCLAIMER =
  "Some thresholds and clause references used in this check are PLACEHOLDERS that have not been verified against UDCPR 2020 or NBC 2016. " +
  "The results demonstrate the method and are not legal or regulatory advice.";

/** Rules that ran (enabled) and are still unverified. */
export const unverifiedRuleNames = (rules: readonly RuleDefinition[]): string[] => rules.filter((r) => r.enabled && !r.verified).map((r) => r.name);

export interface JsonReportInput {
  report: ComplianceReport;
  rules: readonly RuleDefinition[];
  building: Pick<BuildingModel, "fileName" | "ifcSchema" | "projectName" | "units">;
  extraction: Pick<ExtractionReport, "counts">;
  /** Plain-language description of an element (optional), e.g. "Door 762 × 2032 mm, Level 1 · near A101 Foyer". */
  describe?: (elementId: string) => string | undefined;
}

export function buildJsonReport({ report, rules, building, extraction, describe = () => undefined }: JsonReportInput) {
  const unverified = unverifiedRuleNames(rules);
  return {
    format: "bim-code-compliance-report",
    formatVersion: REPORT_FORMAT_VERSION,
    generatedAt: report.generatedAt,
    disclaimer: unverified.length > 0 ? PLACEHOLDER_DISCLAIMER : null,
    unverifiedRules: unverified,
    model: {
      fileName: building.fileName,
      ifcSchema: building.ifcSchema,
      projectName: building.projectName,
      units: building.units,
      elementCounts: extraction.counts,
    },
    /** What the user entered under Project details (plot area, permissible FSI...): the plot rules mean nothing without it. */
    project: report.project,
    summary: report.summary,
    rules: rules.map((rule) => ({
      id: rule.id,
      name: rule.name,
      description: rule.description,
      standard: rule.standard,
      clauseRef: rule.clauseRef,
      verified: rule.verified,
      severity: rule.severity,
      enabled: rule.enabled,
      params: rule.params,
    })),
    results: report.results.map((result) => ({
      ruleId: result.ruleId,
      ruleName: result.ruleName,
      error: result.error,
      counts: {
        checked: result.checkedElementIds.length,
        checkedUsingGeometryEstimate: result.fallbackElementIds.length,
        notApplicable: result.notApplicableElementIds.length,
        couldNotCheck: result.skipped.length,
        violations: result.violations.length,
      },
      violations: result.violations.map((v) => ({
        elementId: v.elementId,
        ifcGlobalId: v.ifcGlobalId,
        elementName: v.elementName,
        elementDescription: describe(v.elementId) ?? null,
        severity: v.severity,
        measured: v.measured,
        required: v.required,
        unit: v.unit,
        comparison: v.comparison,
        valueSource: v.valueSource,
        clauseRef: v.clauseRef,
        message: v.message,
      })),
      couldNotCheck: result.skipped.map((s) => ({ ...s, elementDescription: describe(s.elementId) ?? null })),
      notes: result.notes,
    })),
  };
}

export const toJson = (input: JsonReportInput): string => JSON.stringify(buildJsonReport(input), null, 2) + "\n";
