import { legacyScreeningRules } from "@/lib/rules/test-helpers";
import { describe, expect, it } from "vitest";
import { COMPLIANT_PROJECT, compliantModel, nonCompliantModel } from "@/lib/domain/fixtures/models";
import { runRules } from "@/lib/rules";
import type { ComplianceReport, RuleDefinition, Violation } from "@/lib/rules";
import { CSV_COLUMNS, PLACEHOLDER_DISCLAIMER, buildJsonReport, exportFileName, toCsv, toJson } from "./index";

/** A deliberately small RFC 4180 parser, written independently of the writer, to prove the file round-trips. */
function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') {
        field += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else field += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ",") {
      row.push(field);
      field = "";
    } else if (ch === "\r" && text[i + 1] === "\n") {
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
      i++;
    } else field += ch;
  }
  if (field !== "" || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

const NOW = "2026-03-04T10:00:00.000Z";
const building = nonCompliantModel();
const rules = legacyScreeningRules();
const report = runRules(building, rules, NOW);
const column = (name: (typeof CSV_COLUMNS)[number]) => CSV_COLUMNS.indexOf(name);

/** Replace one violation's text fields, to test escaping without touching the rule code. */
function withViolation(patch: Partial<Violation>): ComplianceReport {
  const base = report.violations[0];
  const changed = { ...base, ...patch };
  return {
    ...report,
    results: [{ ...report.results.find((r) => r.ruleId === base.ruleId)!, violations: [changed], skipped: [] }],
    violations: [changed],
  };
}

describe("toCsv", () => {
  const rows = parseCsv(toCsv(report, rules));
  const body = rows.slice(1);

  it("has the documented header and one row per violation and per could-not-check element", () => {
    expect(rows[0]).toEqual([...CSV_COLUMNS]);
    const skipped = report.results.reduce((n, r) => n + r.skipped.length, 0);
    expect(report.violations.length).toBe(9);
    expect(skipped).toBe(6); // 3 elements + the building for each of the 3 plot rules (no project details entered)
    expect(body).toHaveLength(report.violations.length + skipped);
    expect(body.every((r) => r.length === CSV_COLUMNS.length)).toBe(true);
  });

  it("writes violation rows first, then could_not_check rows, with numbers as plain numbers", () => {
    const outcomes = body.map((r) => r[column("outcome")]);
    expect(outcomes.filter((o) => o === "violation")).toHaveLength(9);
    expect(outcomes.filter((o) => o === "could_not_check")).toHaveLength(6);
    expect(outcomes.lastIndexOf("violation")).toBeLessThan(outcomes.indexOf("could_not_check"));
    const first = body[0];
    expect(Number(first[column("measured")])).toBe(report.violations[0].measured);
    expect(Number(first[column("required")])).toBe(report.violations[0].required);
    expect(first[column("measured")]).not.toMatch(/[,\s]/); // no thousands separator, whatever the locale
  });

  it("carries the placeholder flag and the clause reference on every row", () => {
    for (const r of body) {
      expect(r[column("rule_verified")]).toBe("false"); // all shipped rules are unverified placeholders
      expect(r[column("clause_ref")]).toMatch(/TODO: verify/);
    }
  });

  it("states a verified rule as verified", () => {
    const verified: RuleDefinition[] = rules.map((r) => ({ ...r, verified: true }));
    const parsed = parseCsv(toCsv(report, verified)).slice(1);
    expect(parsed.every((r) => r[column("rule_verified")] === "true")).toBe(true);
  });

  it("uses CRLF line ends and ends with a line break", () => {
    const text = toCsv(report, rules);
    expect(text.endsWith("\r\n")).toBe(true);
    expect(text.replace(/\r\n/g, "").includes("\n")).toBe(false);
  });

  it("round-trips commas, quotes, line breaks and Unicode in text fields", () => {
    const name = 'Room "A", north\r\nwing\nend — ₹ café 日本';
    const parsed = parseCsv(toCsv(withViolation({ elementName: name, message: "a, b, \"c\"" }), rules));
    expect(parsed).toHaveLength(2);
    expect(parsed[1][column("element_name")]).toBe(name);
    expect(parsed[1][column("message")]).toBe('a, b, "c"');
  });

  it("quotes a field whose only special character is a line break", () => {
    const parsed = parseCsv(toCsv(withViolation({ elementName: "first\r\nsecond" }), rules));
    expect(parsed).toHaveLength(2);
    expect(parsed[1][column("element_name")]).toBe("first\r\nsecond");
  });

  it.each(["=HYPERLINK(\"http://evil\",\"x\")", "+1+1", "-2+3", "@SUM(A1)", "\tcmd", "\rcmd"])("neutralises a formula-looking name: %j", (name) => {
    const parsed = parseCsv(toCsv(withViolation({ elementName: name }), rules));
    const cell = parsed[1][column("element_name")];
    expect(cell.startsWith("'")).toBe(true);
    expect(cell.slice(1)).toBe(name);
  });

  it("leaves ordinary text and negative numbers untouched", () => {
    const parsed = parseCsv(toCsv(withViolation({ elementName: "Door 1-2", measured: -5 }), rules));
    expect(parsed[1][column("element_name")]).toBe("Door 1-2");
    expect(parsed[1][column("measured")]).toBe("-5");
  });

  it("never writes NaN or Infinity", () => {
    const text = toCsv(withViolation({ measured: Number.NaN, required: Number.POSITIVE_INFINITY }), rules);
    expect(text).not.toMatch(/NaN|Infinity/);
  });

  it("writes the plain description beside the model's own name, and leaves it empty when none is given", () => {
    const described = parseCsv(toCsv(report, rules, (id) => `Described ${id}`)).slice(1);
    expect(described.every((r) => r[column("element_description")] === `Described ${r[column("element_id")]}`)).toBe(true); // violations and could-not-check rows
    expect(body.every((r) => r[column("element_description")] === "")).toBe(true);
  });

  it("gives a header-only file for a report with nothing in it", () => {
    const empty = runRules(compliantModel(), rules.map((r) => ({ ...r, enabled: false })), NOW);
    expect(toCsv(empty, rules)).toBe(CSV_COLUMNS.join(",") + "\r\n");
  });
});

describe("buildJsonReport / toJson", () => {
  const input = { report, rules, building, extraction: { counts: { IfcDoor: building.doors.length } } };

  it("parses back and describes the model, the summary and every rule", () => {
    const parsed = JSON.parse(toJson(input));
    expect(parsed.format).toBe("bim-code-compliance-report");
    expect(parsed.generatedAt).toBe(NOW);
    expect(parsed.model.fileName).toBe(building.fileName);
    expect(parsed.summary).toEqual(report.summary);
    expect(parsed.rules).toHaveLength(rules.length);
    expect(parsed.results).toHaveLength(report.results.length);
    const total = parsed.results.reduce((n: number, r: { violations: unknown[] }) => n + r.violations.length, 0);
    expect(total).toBe(report.violations.length);
  });

  it("includes the plain description of each element when given, null when not", () => {
    const withText = JSON.parse(toJson({ ...input, describe: (id) => `Described ${id}` }));
    const first = withText.results.flatMap((r: { violations: { elementId: string; elementDescription: string | null }[] }) => r.violations)[0];
    expect(first.elementDescription).toBe(`Described ${first.elementId}`);
    const without = JSON.parse(toJson(input));
    expect(without.results.flatMap((r: { violations: { elementDescription: unknown }[] }) => r.violations)[0].elementDescription).toBeNull();
  });

  it("includes disabled rules, with the thresholds they had", () => {
    const edited = rules.map((r, i) => (i === 0 ? { ...r, enabled: false, params: { ...r.params, minWidthMm: 1234 } } : r));
    const parsed = JSON.parse(toJson({ ...input, rules: edited }));
    expect(parsed.rules[0].enabled).toBe(false);
    expect(parsed.rules[0].params.minWidthMm).toBe(1234);
  });

  it("carries the disclaimer and names the unverified rules while any enabled rule is unverified", () => {
    const parsed = buildJsonReport(input);
    expect(parsed.disclaimer).toBe(PLACEHOLDER_DISCLAIMER);
    expect(parsed.unverifiedRules.length).toBe(rules.length);
  });

  it("has no disclaimer when every enabled rule is verified", () => {
    const verified = rules.map((r) => ({ ...r, verified: true }));
    expect(buildJsonReport({ ...input, rules: verified }).disclaimer).toBeNull();
  });

  it("does not count a switched-off unverified rule as unverified", () => {
    const mixed = rules.map((r, i) => ({ ...r, verified: i !== 0, enabled: i !== 0 }));
    expect(buildJsonReport({ ...input, rules: mixed }).unverifiedRules).toEqual([]);
  });

  it("is deterministic and contains no NaN (which JSON would turn into null)", () => {
    expect(toJson(input)).toBe(toJson(input));
    const hasNull = (value: unknown): boolean => value === null || (typeof value === "object" && Object.values(value as object).some(hasNull));
    const violations = JSON.parse(toJson({ ...input, describe: (id) => `Described ${id}` })).results.flatMap((r: { violations: unknown[] }) => r.violations);
    expect(violations.length).toBe(9);
    expect(violations.some(hasNull)).toBe(false);
  });
});

describe("plot rules in the exports", () => {
  it("JSON keeps the project details the rules ran with", () => {
    const withProject = runRules(compliantModel(), rules, NOW, COMPLIANT_PROJECT);
    const json = JSON.parse(toJson({ report: withProject, rules, building: compliantModel(), extraction: { counts: {} } }));
    expect(json.project).toEqual({ plotAreaMm2: 200_000_000, permissibleFsi: 1, heightLimitMm: null, declaredHeightMm: null });
  });

  it("CSV names each value source, including a height entered by the user", () => {
    const tall = runRules(compliantModel(), rules.map((r) => (r.id === "building-height-max" ? { ...r, params: { ...r.params, maxHeightMm: 1000 } } : r)), NOW, {
      ...COMPLIANT_PROJECT,
      declaredHeightMm: 2000,
    });
    const body = parseCsv(toCsv(tall, rules)).slice(1);
    const heightRow = body.find((r) => r[column("rule_id")] === "building-height-max")!;
    expect(heightRow[column("value_source")]).toBe("entered by user");
    expect(heightRow[column("element_id")]).toBe("800");
    expect(heightRow[column("measured_display")]).toBe("2,000 mm");
  });
});

describe("exportFileName", () => {
  it("builds name-compliance-date.ext", () => {
    expect(exportFileName("my-house.ifc", "csv", NOW, false)).toBe("my-house-compliance-2026-03-04.csv");
  });
  it("says unverified in the name", () => {
    expect(exportFileName("my-house.ifc", "json", NOW, true)).toBe("my-house-compliance-unverified-2026-03-04.json");
  });
  it("removes path characters, spaces, accents and control characters", () => {
    expect(exportFileName("../Café Plan (v2)\u0000.IFC", "csv", NOW, false)).toBe("Cafe-Plan-v2-compliance-2026-03-04.csv");
  });
  it("falls back to 'model' and 'undated'", () => {
    expect(exportFileName("日本.ifc", "csv", "not a date", false)).toBe("model-compliance-undated.csv");
  });
  it("truncates a very long name", () => {
    const name = exportFileName("a".repeat(300) + ".ifc", "csv", NOW, false);
    expect(name.length).toBeLessThan(100);
    expect(name.endsWith("-compliance-2026-03-04.csv")).toBe(true);
  });
});
