"use client";

import { Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { downloadText } from "@/lib/download";
import type { LoadedIfc } from "@/lib/ifc/load-ifc";
import { indexElements } from "@/lib/element-index";
import { exportFileName, toCsv, toJson, unverifiedRuleNames } from "@/lib/export";
import type { ComplianceReport, RuleDefinition } from "@/lib/rules";

interface ExportButtonsProps {
  result: LoadedIfc;
  report: ComplianceReport;
  rules: readonly RuleDefinition[];
}

/** Two buttons that save the current results. The files are built in the browser and never sent anywhere. */
export function ExportButtons({ result, report, rules }: ExportButtonsProps) {
  const nothingToExport = report.summary.rulesRun === 0;
  const unverified = unverifiedRuleNames(rules).length > 0;
  const describe = (elementId: string): string | undefined => {
    const info = indexElements(result.building).get(elementId);
    return info ? [info.label, info.where].filter(Boolean).join(", ") : undefined;
  };

  const exportCsv = () =>
    downloadText(exportFileName(result.fileName, "csv", report.generatedAt, unverified), "text/csv", toCsv(report, rules, describe), { bom: true });
  const exportJson = () =>
    downloadText(
      exportFileName(result.fileName, "json", report.generatedAt, unverified),
      "application/json",
      toJson({ report, rules, building: result.building, extraction: result.report, describe }),
    );

  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button type="button" variant="outline" size="sm" onClick={exportCsv} disabled={nothingToExport}>
        <Download aria-hidden="true" /> Export CSV
      </Button>
      <Button type="button" variant="outline" size="sm" onClick={exportJson} disabled={nothingToExport}>
        <Download aria-hidden="true" /> Export JSON
      </Button>
      {nothingToExport && <span className="text-xs text-muted-foreground">Switch a rule on to export.</span>}
    </div>
  );
}
