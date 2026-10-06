import { OctagonAlert } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import type { ComplianceReport } from "@/lib/rules";

/** The headline numbers of a compliance run, plus any rule that could not run at all. */
export function ResultsSummary({ report }: { report: ComplianceReport }) {
  const { summary } = report;
  const failedRules = report.results.filter((r) => r.error !== null);
  const stats = [
    { label: "Violations", value: summary.violations },
    { label: "Elements checked", value: summary.elementsChecked },
    { label: "Could not check", value: summary.skipped },
    { label: "Not applicable", value: summary.notApplicable },
  ];
  return (
    <div className="space-y-3">
      <dl className="grid grid-cols-2 gap-2">
        {stats.map((stat) => (
          <div key={stat.label} className="rounded-md border p-2">
            <dd className="text-xl font-semibold tabular-nums">{stat.value}</dd>
            <dt className="text-xs text-muted-foreground">{stat.label}</dt>
          </div>
        ))}
      </dl>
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
