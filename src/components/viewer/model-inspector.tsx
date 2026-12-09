import { ChevronLeft, ChevronRight, Crosshair, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { ElementInfo } from "@/lib/element-index";
import { describeSource, formatValue, friendlyType, limitWords, type ElementFindings } from "@/lib/rules";
import type { ViolationPin } from "@/lib/violation-pins";

export function ModelInspector({ element, ifcType, findings, pending, pins, onLocate, onClear, onReview }: {
  element: ElementInfo | undefined;
  ifcType: string;
  findings: ElementFindings | undefined;
  pending: number;
  pins: readonly ViolationPin[];
  onLocate: (id: string) => void;
  onClear: () => void;
  onReview: () => void;
}) {
  const pinIndex = pins.findIndex((pin) => pin.elementId === element?.id);
  const total = findings?.violations.length ?? 0;
  const finding = findings?.violations.find((item) => !item.clauseRef.startsWith("TODO")) ?? findings?.violations[0];

  return (
    <section aria-label="Model selection" className="space-y-2 rounded-xl border border-slate-200 bg-background/95 p-3 shadow-lg shadow-slate-950/10 backdrop-blur-sm dark:border-slate-700">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-xs font-medium text-muted-foreground">{[friendlyType(ifcType), element?.storeyName].filter(Boolean).join(" · ")}</p>
          <h3 className="truncate text-sm font-semibold" title={element?.label}>{element?.label ?? friendlyType(ifcType)}</h3>
        </div>
        <Button variant="ghost" size="icon-sm" aria-label="Clear model selection" onClick={onClear}><X aria-hidden="true" /></Button>
      </div>
      {finding ? (
        <div className="rounded-lg border bg-muted/50 px-2.5 py-2">
          <p className="text-xs font-medium">{finding.ruleName} <span className="font-normal text-muted-foreground">· {describeSource(finding.valueSource).badge}</span></p>
          <p className="mt-0.5 flex flex-wrap gap-x-2 text-xs">
            <span>Found <strong>{formatValue(finding.measured, finding.unit)}</strong></span>
            <span>Needs {limitWords(finding.comparison)} <strong>{formatValue(finding.required, finding.unit)}</strong></span>
          </p>
        </div>
      ) : (
        <p className="text-xs text-muted-foreground">
          {findings ? `${findings.passedRules.length} within limit` : "No completed checks"}
          {pending > 0 && ` · ${pending} pending`}
        </p>
      )}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Button variant="outline" size="sm" onClick={onReview}>Review details{total > 1 && ` (${total} findings)`}</Button>
        <div className="flex items-center gap-1">
          {element && <Button variant="ghost" size="icon-sm" title="Frame selection" aria-label="Frame selection" onClick={() => onLocate(element.id)}><Crosshair aria-hidden="true" /></Button>}
          {pinIndex >= 0 && pins.length > 1 && (
            <div aria-label="Navigate findings" role="group" className="flex items-center gap-1">
              <Button variant="ghost" size="icon-sm" title="Previous finding" aria-label="Previous finding"
                onClick={() => onLocate(pins[(pinIndex + pins.length - 1) % pins.length].elementId)}><ChevronLeft aria-hidden="true" /></Button>
              <span className="text-xs tabular-nums text-muted-foreground">{pinIndex + 1} / {pins.length}</span>
              <Button variant="ghost" size="icon-sm" title="Next finding" aria-label="Next finding"
                onClick={() => onLocate(pins[(pinIndex + 1) % pins.length].elementId)}><ChevronRight aria-hidden="true" /></Button>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
