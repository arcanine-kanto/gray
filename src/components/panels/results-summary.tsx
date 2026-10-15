import { ArrowLeft, CircleCheck, OctagonAlert, OctagonX, PencilLine } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import type { ComplianceReport } from "@/lib/rules";
import { headlineSentence, resultsHeadline } from "@/lib/results-view";

/**
 * What a reader needs first, in order: how many problems and where (one sentence), what to do next if some checks are waiting for
 * input, then the smaller counts as plain text. Rules that could not run at all are shown as errors.
 */
export function ResultsSummary({ report, wholeBuildingId }: { report: ComplianceReport; wholeBuildingId: string }) {
  const h = resultsHeadline(report, wholeBuildingId);
  const failedRules = report.results.filter((r) => r.error !== null);
  const clean = h.violations === 0;
  const Icon = clean ? CircleCheck : OctagonX;

  return (
    <div className="space-y-3">
      <div className="flex items-start gap-3 rounded-md border p-3" role="status">
        <Icon className={clean ? "mt-1 size-5 shrink-0 text-green-700 dark:text-green-400" : "mt-1 size-5 shrink-0 text-red-700 dark:text-red-400"} aria-hidden="true" />
        <div className="min-w-0">
          <p className="text-2xl leading-tight font-semibold tabular-nums">
            {h.violations} <span className="text-base font-medium">violation{h.violations === 1 ? "" : "s"}</span>
          </p>
          <p className="text-sm text-muted-foreground">{headlineSentence(h)}</p>
        </div>
      </div>

      {h.needsProjectDetails.length > 0 && (
        <Alert>
          <PencilLine className="size-4" aria-hidden="true" />
          <AlertTitle>
            {h.needsProjectDetails.length === 1 ? "1 plot check is" : `${h.needsProjectDetails.length} plot checks are`} waiting for Project details
          </AlertTitle>
          <AlertDescription>
            <ul className="list-disc space-y-0.5 pl-4">
              {h.needsProjectDetails.map((item) => (
                <li key={item.ruleName}>
                  <span className="font-medium">{item.ruleName}:</span> {item.reason}
                </li>
              ))}
            </ul>
            <a href="#project-details" className="mt-1 inline-flex items-center gap-1 font-medium underline underline-offset-2">
              <ArrowLeft className="size-3.5" aria-hidden="true" /> Go to Project details
            </a>
          </AlertDescription>
        </Alert>
      )}

      <p className="text-xs text-muted-foreground">
        {report.summary.elementsChecked} checked · {h.couldNotCheck} could not be checked (missing data) · {report.summary.notApplicable} not applicable
      </p>

      {failedRules.map((rule) => (
        <Alert key={rule.ruleId} variant="destructive" role="alert">
          <OctagonAlert className="size-4" aria-hidden="true" />
          <AlertTitle>Rule &ldquo;{rule.ruleName}&rdquo; could not run</AlertTitle>
          <AlertDescription>{rule.error}</AlertDescription>
        </Alert>
      ))}
    </div>
  );
}
