/**
 * Rule engine types. A rule is two halves:
 *
 *   DATA  (RuleDefinition, lives in rules.config.json): id, clause reference, severity, on/off, thresholds.
 *   CODE  (RuleEvaluator, a small pure function):       takes the building model + the thresholds, returns what it found.
 *
 * Because thresholds are data, editing one in the UI needs no code change, and the same evaluator can serve several rules
 * (e.g. a "minimum area" evaluator for bedrooms and another for kitchens, just with different thresholds and keywords).
 *
 * Rules only ever see the normalized BuildingModel (plain objects, millimetres), never IFC or web-ifc.
 */
import type { ProjectInfo } from "@/lib/domain/project";
import type { BuildingModel } from "@/lib/domain/types";

export type Severity = "error" | "warning" | "info";

export type RuleCategory = "egress" | "room-size" | "height" | "stairs" | "light-ventilation" | "fire-life-safety" | "planning";

/** Unit of a measured / required value. */
/** "ratio" is shown as a percentage (window share 10%); "factor" as a plain number (FSI 1.10), where a percentage would mislead. */
export type Unit = "mm" | "mm2" | "ratio" | "factor" | "count";

export type ParamValue = number | string | boolean | string[];
export type RuleParams = Record<string, ParamValue>;

/** How the UI should render one editable parameter, so no per-rule UI code is needed. */
export interface ParamMeta {
  key: string;
  label: string;
  /** "number" is a plain number (a factor, a tolerance); "ratio" is shown as a percentage. */
  kind: Unit | "number" | "boolean" | "text-list";
  min?: number;
  max?: number;
  step?: number;
  /** One line of help shown under the field. */
  help?: string;
}

/** The DATA half of a rule. This is exactly one entry of rules.config.json. */
export interface RuleDefinition {
  id: string;
  name: string;
  description: string;
  category: RuleCategory;
  standard: "UDCPR 2020" | "NBC 2016";
  /** Clause reference. Until verified by a person it reads "TODO: verify against ...". */
  clauseRef: string;
  /**
   * The numeric limits and clause were checked against the regulation edition in clauseRef.
   * Coverage, measurement quality and applicability still depend on the project and the IFC evidence.
   */
  verified: boolean;
  severity: Severity;
  enabled: boolean;
  /** Thresholds and options, e.g. { minWidthMm: 800 }. */
  params: RuleParams;
  paramMeta: ParamMeta[];
  /** Key into the evaluator registry. */
  evaluatorId: string;
}

/**
 * Where a measured number came from. Always stated in the message so a reader can judge how far to trust it.
 * "user" = typed into Project details (e.g. the building height as the architect measured it).
 */
export type ValueSource = "ifc" | "geometry" | "user";

/** What an evaluator reports for one element that breaks the rule. The engine turns it into a full Violation. */
export interface Finding {
  elementId: string;
  ifcGlobalId: string;
  elementName: string;
  measured: number;
  required: number;
  unit: Unit;
  /** "min": the rule requires at least `required`. "max": at most. */
  comparison: "min" | "max";
  valueSource: ValueSource;
  /** One or two plain sentences: what was measured, what is required, and where the number came from. */
  message: string;
}

/** A Finding plus the rule it belongs to: the unit shown in the results table and exported. */
export interface Violation extends Finding {
  ruleId: string;
  ruleName: string;
  clauseRef: string;
  severity: Severity;
}

/** An element the rule could NOT evaluate because data was missing. Never silently treated as a pass or a fail. */
export interface SkippedElement {
  elementId: string;
  elementName: string;
  reason: string;
  /** True when typing a value under Project details would let the rule run (the UI then points the user there). */
  needsProjectDetails?: boolean;
  /** The reviewer can supply the room use in the Rooms panel. */
  needsRoomUse?: boolean;
}

/** A remark about one element that is not a violation: how a value was obtained, or why some data was not trusted. */
export interface ElementNote {
  elementId: string;
  elementName: string;
  message: string;
}

/** What an evaluator returns. */
export interface RuleOutcome {
  /** Every element that WAS evaluated, passing or failing. Drives the green highlight. */
  checkedElementIds: string[];
  /** The subset of checked elements whose result relied on the geometry fallback (an estimate, not a declared value). */
  fallbackElementIds: string[];
  /** Elements the rule does not apply to (e.g. a bathroom for a habitable-room rule). Not a data problem, so not "skipped". */
  notApplicableElementIds: string[];
  findings: Finding[];
  skipped: SkippedElement[];
  /** Data-quality remarks, shown in the element's details (e.g. "declared RiserHeight contradicts the geometry"). */
  notes: ElementNote[];
}

/**
 * The CODE half of a rule. Pure: the same inputs always give the same outputs, and it touches no globals.
 * `project` holds what the user entered about the plot; element rules ignore it, and plot rules treat it as "nothing entered" when absent.
 */
export type RuleEvaluator = (model: BuildingModel, params: RuleParams, project?: ProjectInfo) => RuleOutcome;

export interface RuleResult {
  ruleId: string;
  ruleName: string;
  checkedElementIds: string[];
  fallbackElementIds: string[];
  notApplicableElementIds: string[];
  violations: Violation[];
  skipped: SkippedElement[];
  notes: ElementNote[];
  /** Set when the rule could not run at all (bad parameter, unknown evaluator, unexpected failure). Other rules still ran. */
  error: string | null;
}

export interface ComplianceReport {
  modelFileName: string;
  /** ISO timestamp, supplied by the caller so the engine stays pure. */
  generatedAt: string;
  /** The project details the rules ran with, kept with the report for the same reason the rules are (see export/json.ts). */
  project: ProjectInfo;
  results: RuleResult[];
  /** All violations of all rules, flattened, for the table and for export. */
  violations: Violation[];
  summary: {
    rulesRun: number;
    rulesWithErrors: number;
    elementsChecked: number;
    violations: number;
    skipped: number;
    notApplicable: number;
  };
}
