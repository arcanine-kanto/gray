/**
 * CSV export of a compliance report: one row per violation, plus one row per element a rule COULD NOT CHECK (so a reader of the file sees
 * what was not verified, not only what failed). Pure function; the download itself is in src/lib/download.ts.
 *
 * Two things matter here beyond the format:
 *  - FORMULA INJECTION. Element names come from the IFC file, which is untrusted. A name such as  =HYPERLINK("http://evil","click")  would run as a
 *    formula when the CSV is opened in Excel or Sheets. Any TEXT cell that starts with = + - @ tab or CR is therefore prefixed with an apostrophe.
 *    (Numbers are written as numbers and are not text, so a negative value is untouched.)
 *  - The placeholder warning travels with the data: every row has the rule's `rule_verified` flag.
 *
 * Format: RFC 4180 (comma separated, fields with comma / quote / line break quoted, quotes doubled, CRLF line ends), UTF-8.
 * Numbers use a dot as the decimal separator and no thousands separator, whatever the user's locale.
 */
import { formatValue } from "@/lib/rules/format";
import type { ComplianceReport, RuleDefinition, Violation } from "@/lib/rules/types";

export const CSV_COLUMNS = [
  "outcome",
  "severity",
  "rule_id",
  "rule_name",
  "standard",
  "clause_ref",
  "rule_verified",
  "element_id",
  "ifc_global_id",
  "element_name",
  "element_description",
  "measured",
  "required",
  "unit",
  "requirement",
  "measured_display",
  "required_display",
  "value_source",
  "message",
] as const;

type Cell = string | number | boolean | null;

const NEEDS_QUOTES = /[",\r\n]/;
/** Characters that make a spreadsheet treat a text cell as a formula. */
const FORMULA_START = /^[=+\-@\t\r]/;

/** Make a TEXT value safe to open in a spreadsheet, and quote it if the format requires. */
function textCell(value: string): string {
  const safe = FORMULA_START.test(value) ? `'${value}` : value;
  return NEEDS_QUOTES.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

function cell(value: Cell): string {
  if (value === null) return "";
  if (typeof value === "number") return Number.isFinite(value) ? String(value) : ""; // never write NaN / Infinity
  if (typeof value === "boolean") return value ? "true" : "false";
  return textCell(value);
}

/** Human-readable value, or empty when the number is not finite (formatValue would print "NaN mm"). */
const display = (value: number, unit: Violation["unit"]): string => (Number.isFinite(value) ? formatValue(value, unit) : "");

const row = (cells: Cell[]): string => cells.map(cell).join(",");

/** @param describe plain-language description of an element, e.g. "Door 762 × 2032 mm, Level 1 · near A101 Foyer". Optional. */
export function toCsv(report: ComplianceReport, rules: readonly RuleDefinition[], describe: (elementId: string) => string | undefined = () => undefined): string {
  const ruleById = new Map(rules.map((rule) => [rule.id, rule]));
  const lines: string[] = [CSV_COLUMNS.join(",")];

  const violationRow = (v: Violation): Cell[] => {
    const rule = ruleById.get(v.ruleId);
    return [
      "violation",
      v.severity,
      v.ruleId,
      v.ruleName,
      rule?.standard ?? "",
      v.clauseRef,
      rule?.verified ?? false,
      v.elementId,
      v.ifcGlobalId,
      v.elementName,
      describe(v.elementId) ?? "",
      v.measured,
      v.required,
      v.unit,
      v.comparison === "min" ? "at least" : "at most",
      display(v.measured, v.unit),
      display(v.required, v.unit),
      v.valueSource === "ifc" ? "IFC" : "estimated from geometry",
      v.message,
    ];
  };
  for (const result of report.results) for (const v of result.violations) lines.push(row(violationRow(v)));

  for (const result of report.results) {
    const rule = ruleById.get(result.ruleId);
    for (const s of result.skipped) {
      lines.push(
        row(["could_not_check", "", result.ruleId, result.ruleName, rule?.standard ?? "", rule?.clauseRef ?? "", rule?.verified ?? false, s.elementId, "", s.elementName, describe(s.elementId) ?? "", null, null, "", "", "", "", "", s.reason]),
      );
    }
  }
  return lines.join("\r\n") + "\r\n";
}
