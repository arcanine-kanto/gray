import { X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { ElementInfo } from "@/lib/element-index";
import { describeClause, formatValue, friendlyType, limitWords, type ElementFindings, type RuleNote, type SkippedNote } from "@/lib/rules";
import { SeverityLabel } from "./violations-table";

interface ElementDetailsProps {
  elementId: string;
  /** Facts from the building model, or null for an element outside the checked kinds (e.g. a slab). */
  info: ElementInfo | null;
  /** Fallback label from the 3D mesh when `info` is null. */
  meshType: string | null;
  findings: ElementFindings | undefined;
  skipped: SkippedNote[];
  notApplicable: RuleNote[];
  /** Data-quality remarks from the rules (how a value was obtained, what was not trusted). */
  notes: (RuleNote & { message: string })[];
  onClear: () => void;
}

/** Everything the rules say about one selected element: what was measured, what is required, which clause, and where the number came from. */
export function ElementDetails({ elementId, info, meshType, findings, skipped, notApplicable, notes, onClear }: ElementDetailsProps) {
  const type = info?.ifcType ?? meshType;
  const title = info?.label ?? `${type ? friendlyType(type) : "Element"} #${elementId}`;
  const nothing = !findings && skipped.length === 0 && notApplicable.length === 0 && notes.length === 0;
  return (
    <section aria-label="Selected element" className="space-y-3 rounded-md border bg-card p-3 text-card-foreground">
      <header className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="text-sm font-semibold break-words">{title}</h3>
          <p className="text-xs text-muted-foreground">
            {[type ? friendlyType(type) : "Unknown type", info?.where].filter(Boolean).join(" · ")}
          </p>
        </div>
        <Button variant="ghost" size="icon" aria-label="Clear selection" onClick={onClear} className="size-7 shrink-0">
          <X className="size-4" aria-hidden="true" />
        </Button>
      </header>

      {info && (info.name !== info.label || info.ifcGlobalId) && (
        <p className="space-y-0.5 text-xs break-all text-muted-foreground">
          {info.name !== info.label && (
            <span className="block">
              Name in the model: <span className="font-mono">{info.name}</span>
            </span>
          )}
          {info.ifcGlobalId && (
            <span className="block">
              GlobalId: <span className="font-mono">{info.ifcGlobalId}</span>
            </span>
          )}
        </p>
      )}

      {findings?.violations.map((violation, index) => (
        <div key={`${violation.ruleId}|${index}`} className="space-y-1 rounded-md border border-red-600/30 bg-red-600/5 p-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-sm font-medium">{violation.ruleName}</span>
            <SeverityLabel severity={violation.severity} />
          </div>
          <p className="text-sm tabular-nums">
            Found <strong>{formatValue(violation.measured, violation.unit)}</strong>. Needs {limitWords(violation.comparison)}{" "}
            <strong>{formatValue(violation.required, violation.unit)}</strong>.
          </p>
          <p className="text-xs text-muted-foreground">
            {violation.valueSource === "ifc" ? "Value is written in the IFC file." : "Estimated from the 3D model, not read from the IFC file."}
          </p>
          <p className="text-xs text-muted-foreground">Code reference: {describeClause(violation.clauseRef).text}</p>
          <details className="text-xs text-muted-foreground">
            <summary className="cursor-pointer">More detail</summary>
            <p className="pt-1">{violation.message}</p>
          </details>
        </div>
      ))}

      {findings?.passedRules.map((rule) => (
        <p key={rule.ruleId} className="text-sm">
          <Badge variant="secondary">Passes</Badge> {rule.ruleName}
        </p>
      ))}
      {findings?.estimated && (
        <p className="text-xs text-muted-foreground">At least one check used a value estimated from the 3D model, because the IFC file has no usable value for it.</p>
      )}

      {notes.map((note, index) => (
        <p key={`${note.ruleId}|${index}`} className="rounded-md border border-amber-600/30 bg-amber-600/5 p-2 text-sm">
          <Badge variant="outline">Note</Badge> {note.message}
        </p>
      ))}

      {skipped.map((item) => (
        <p key={item.ruleId} className="text-sm">
          <Badge variant="outline">Could not check</Badge> {item.ruleName}: {item.reason}
        </p>
      ))}
      {notApplicable.map((item) => (
        <p key={item.ruleId} className="text-sm text-muted-foreground">
          <Badge variant="outline">Not applicable</Badge> {item.ruleName}
        </p>
      ))}
      {nothing && <p className="text-sm text-muted-foreground">No rule evaluates this kind of element.</p>}
    </section>
  );
}
