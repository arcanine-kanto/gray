import { resultsHeadline } from "@/lib/results-view";
import type { ComplianceReport } from "@/lib/rules";

export function ResultsSummary({ report, wholeBuildingId, actions }: {
  report: ComplianceReport;
  wholeBuildingId: string;
  actions: number;
}) {
  const { needsProjectDetails } = resultsHeadline(report, wholeBuildingId);
  return (
    <div className="space-y-1 rounded-md border p-3 text-sm" role="status">
      <p className="font-semibold">{actions} open {actions === 1 ? "action" : "actions"}</p>
      <p className="text-xs text-muted-foreground">{report.summary.rulesRun} rules run · {report.summary.elementsChecked} elements checked</p>
      {needsProjectDetails.length > 0 && (
        <a href="#project-details" className="text-xs font-medium underline underline-offset-2">
          Enter project details for {needsProjectDetails.length} pending {needsProjectDetails.length === 1 ? "check" : "checks"}
        </a>
      )}
    </div>
  );
}
