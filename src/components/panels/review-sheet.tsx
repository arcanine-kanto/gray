import { ROOM_USE_LABELS } from "@/lib/domain/room-use";
import type { ElementInfo } from "@/lib/element-index";
import { displayProjectField, PLINTH_CLEARANCE_FIELD, PROJECT_FIELDS } from "@/lib/project-fields";
import { ACTION_LABELS, type ReviewItem } from "@/lib/review-queue";
import type { ReviewNotes } from "@/lib/review-session";
import type { ComplianceReport, RuleDefinition } from "@/lib/rules/types";

export function ReviewSheet({ projectName, review, report, rules, items, info }: {
  projectName: string;
  review: ReviewNotes;
  report: ComplianceReport;
  rules: readonly RuleDefinition[];
  items: readonly ReviewItem[];
  info: ReadonlyMap<string, ElementInfo>;
}) {
  const definitions = new Map(rules.map((rule) => [rule.id, rule]));
  const inputs = PROJECT_FIELDS.flatMap((field) => {
    const value = report.project[field.key];
    return value == null ? [] : [[field.label, `${displayProjectField(value, field)} ${field.unit}`.trim()]];
  });
  const { plinthDatum, plinthClearanceMm, roomUses } = report.project;
  if (plinthDatum && plinthClearanceMm != null) inputs.push([
    "Surveyed plinth",
    `${displayProjectField(plinthClearanceMm, PLINTH_CLEARANCE_FIELD)} m relative to ${plinthDatum === "ground" ? "surrounding ground" : "high flood level"}`,
  ]);

  return (
    <article className="review-sheet">
      <header>
        <p>Articuno · Pre-submission review</p>
        <h1>{review.title.trim() || projectName || "IFC model review"}</h1>
        <p>{report.modelFileName}</p>
        <p>Reviewed {new Date(report.generatedAt).toLocaleDateString()} {review.reviewer.trim() && ` · ${review.reviewer.trim()}`}</p>
        <p>UDCPR 2020 compilation dated 30 January 2025. Confirm local applicability and later amendments.</p>
      </header>
      <h2>Review summary</h2>
      <p>{report.summary.rulesRun} rules run · {report.summary.elementsChecked} elements checked · {items.length} open actions</p>
      <p>{Object.entries(ACTION_LABELS).map(([key, label]) => `${label} ${items.filter((item) => item.action === key).length}`).join(" · ")}</p>
      {review.notes.trim() && <section><h2>Reviewer notes</h2><p className="whitespace-pre-wrap">{review.notes.trim()}</p></section>}
      {inputs.length > 0 && <section><h2>Project inputs</h2><ul>{inputs.map(([label, value]) => <li key={label}>{label} · {value}</li>)}</ul></section>}
      {roomUses && Object.keys(roomUses).length > 0 && (
        <section><h2>Reviewer-assigned room uses</h2><ul>
          {Object.entries(roomUses).map(([id, use]) => {
            const element = info.get(id);
            return use && <li key={id}>{[element?.label ?? `#${id}`, element?.where, ROOM_USE_LABELS[use]].filter(Boolean).join(" · ")}</li>;
          })}
        </ul></section>
      )}
      <h2>Check coverage</h2>
      <table>
        <thead><tr><th scope="col">Rule and source</th><th scope="col">Checked</th><th scope="col">Estimated</th><th scope="col">Skipped</th><th scope="col">Out of scope</th></tr></thead>
        <tbody>{report.results.map((result) => (
          <tr key={result.ruleId}>
            <td>{result.ruleName}<br />{definitions.get(result.ruleId)?.clauseRef}{result.error && <><br />Could not run</>}</td>
            <td>{result.checkedElementIds.length}</td><td>{result.fallbackElementIds.length}</td>
            <td>{result.skipped.length}</td><td>{result.notApplicableElementIds.length}</td>
          </tr>
        ))}</tbody>
      </table>
      {rules.some((rule) => !rule.enabled) && <p className="print-disabled-rules">Checks switched off · {rules.filter((rule) => !rule.enabled).map((rule) => rule.name).join(", ")}</p>}
      <h2>Open actions</h2>
      {items.length === 0 && <p>No actions were identified by the checks that could run.</p>}
      <ol className="print-actions">{items.map((item, i) => (
        <li key={i}>
          <strong>{ACTION_LABELS[item.action]} · {item.element}</strong>
          <p>{[item.where, item.rule, item.clause].filter(Boolean).join(" · ")}</p>
          <p>{item.evidence}</p>
          <p>{item.instruction}</p>
        </li>
      ))}</ol>
    </article>
  );
}
