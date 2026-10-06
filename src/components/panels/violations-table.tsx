"use client";

import { CircleCheck, Info, OctagonX, TriangleAlert } from "lucide-react";
import { useEffect, useRef } from "react";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatValue, type Severity, type Violation } from "@/lib/rules";
import { cn } from "@/lib/utils";

const SEVERITY: Record<Severity, { label: string; Icon: typeof Info; className: string }> = {
  error: { label: "Error", Icon: OctagonX, className: "text-red-700 dark:text-red-400" },
  warning: { label: "Warning", Icon: TriangleAlert, className: "text-amber-700 dark:text-amber-400" },
  info: { label: "Info", Icon: Info, className: "text-blue-700 dark:text-blue-400" },
};

/** Severity is an icon AND a word (never colour alone). */
export function SeverityLabel({ severity }: { severity: Severity }) {
  const { label, Icon, className } = SEVERITY[severity];
  return (
    <span className={cn("inline-flex items-center gap-1 text-xs font-medium", className)}>
      <Icon className="size-3.5" aria-hidden="true" />
      {label}
    </span>
  );
}

export function SourceBadge({ source }: { source: Violation["valueSource"] }) {
  return source === "ifc" ? (
    <Badge variant="secondary" title="The value is written in the IFC file">
      IFC
    </Badge>
  ) : (
    <Badge variant="outline" title="The IFC file has no value; it was estimated from the 3D geometry">
      Estimated
    </Badge>
  );
}

function Row({ violation, selected, onSelect }: { violation: Violation; selected: boolean; onSelect: (elementId: string) => void }) {
  const rowRef = useRef<HTMLTableRowElement>(null);
  // When the element is picked in the 3D view, bring its row into sight.
  useEffect(() => {
    if (selected) rowRef.current?.scrollIntoView({ block: "nearest" });
  }, [selected]);
  const limit = violation.comparison === "min" ? "≥" : "≤";
  return (
    <TableRow ref={rowRef} data-state={selected ? "selected" : undefined}>
      <TableCell className="whitespace-normal">
        <button
          type="button"
          onClick={() => onSelect(violation.elementId)}
          aria-pressed={selected}
          className="block w-full rounded-sm text-left outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
        >
          <span className="block text-sm font-medium break-words">{violation.elementName}</span>
          <span className="block text-xs text-muted-foreground">{violation.ruleName}</span>
          <SeverityLabel severity={violation.severity} />
        </button>
      </TableCell>
      <TableCell className="text-right whitespace-normal">
        <span className="block text-sm font-medium tabular-nums">{formatValue(violation.measured, violation.unit)}</span>
        <span className="block text-xs text-muted-foreground tabular-nums">
          needs {limit} {formatValue(violation.required, violation.unit)}
        </span>
        <SourceBadge source={violation.valueSource} />
      </TableCell>
    </TableRow>
  );
}

/** The violations, one row each. Selecting a row selects the element (and the parent flies the camera to it). */
export function ViolationsTable({ violations, selectedId, onSelect }: { violations: readonly Violation[]; selectedId: string | null; onSelect: (elementId: string) => void }) {
  if (violations.length === 0) {
    return (
      <div className="flex items-start gap-2 rounded-md border p-3 text-sm" role="status">
        <CircleCheck className="mt-0.5 size-4 shrink-0 text-green-700 dark:text-green-400" aria-hidden="true" />
        <p>No violations found by the enabled rules.</p>
      </div>
    );
  }
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Element / rule</TableHead>
          <TableHead className="text-right">Measured / required</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {violations.map((violation, index) => (
          <Row key={`${violation.ruleId}|${violation.elementId}|${index}`} violation={violation} selected={violation.elementId === selectedId} onSelect={onSelect} />
        ))}
      </TableBody>
    </Table>
  );
}
