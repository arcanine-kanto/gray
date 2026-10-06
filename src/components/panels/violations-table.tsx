"use client";

import { CircleCheck, Info, OctagonX, TriangleAlert } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { ElementInfo } from "@/lib/element-index";
import { formatValue, limitWords, type Severity, type Violation } from "@/lib/rules";
import { cn } from "@/lib/utils";

const SEVERITY: Record<Severity, { label: string; Icon: typeof Info; className: string }> = {
  error: { label: "Must fix", Icon: OctagonX, className: "text-red-700 dark:text-red-400" },
  warning: { label: "Should fix", Icon: TriangleAlert, className: "text-amber-700 dark:text-amber-400" },
  info: { label: "For information", Icon: Info, className: "text-blue-700 dark:text-blue-400" },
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
      From file
    </Badge>
  ) : (
    <Badge variant="outline" title="The IFC file has no value; it was estimated from the 3D geometry">
      Estimated
    </Badge>
  );
}

function Row({ violation, number, info, selected, onSelect }: { violation: Violation; number: number | undefined; info: ElementInfo | undefined; selected: boolean; onSelect: (elementId: string) => void }) {
  const rowRef = useRef<HTMLTableRowElement>(null);
  // When the element is picked in the 3D view, bring its row into sight.
  useEffect(() => {
    if (selected) rowRef.current?.scrollIntoView({ block: "nearest" });
  }, [selected]);
  return (
    <TableRow ref={rowRef} data-state={selected ? "selected" : undefined}>
      <TableCell className="whitespace-normal">
        <button
          type="button"
          onClick={() => onSelect(violation.elementId)}
          aria-pressed={selected}
          className="block w-full rounded-sm text-left outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
        >
          <span className="flex items-start gap-2">
            {number !== undefined && (
              // The same number is on the pin in the 3D view.
              <span title="Same number as the pin in the 3D view" className="mt-0.5 inline-flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-red-600 px-1 text-xs font-semibold text-white">
                {number}
              </span>
            )}
            <span className="min-w-0">
              <span className="block text-sm font-medium break-words" title={`Name in the model: ${violation.elementName}`}>
                {info?.label ?? violation.elementName}
              </span>
              {info?.where && <span className="block text-xs break-words text-muted-foreground">{info.where}</span>}
            </span>
          </span>
          <span className="block text-xs text-muted-foreground">{violation.ruleName}</span>
          <SeverityLabel severity={violation.severity} />
        </button>
      </TableCell>
      <TableCell className="text-right whitespace-normal">
        <span className="block text-sm font-medium tabular-nums">{formatValue(violation.measured, violation.unit)}</span>
        <span className="block text-xs text-muted-foreground tabular-nums">
          needs {limitWords(violation.comparison)} <span className="whitespace-nowrap">{formatValue(violation.required, violation.unit)}</span>
        </span>
        <SourceBadge source={violation.valueSource} />
      </TableCell>
    </TableRow>
  );
}

/** Rows drawn at first. A model can have thousands of violations; thousands of table rows would make the page slow for no benefit. */
const INITIAL_ROWS = 100;
const MORE_ROWS = 400;

/** The violations, one row each. Selecting a row selects the element (and the parent flies the camera to it). */
export function ViolationsTable({ violations, numbers, info, selectedId, onSelect }: { violations: readonly Violation[]; numbers: ReadonlyMap<string, number>; info: ReadonlyMap<string, ElementInfo>; selectedId: string | null; onSelect: (elementId: string) => void }) {
  if (violations.length === 0) {
    return (
      <div className="flex items-start gap-2 rounded-md border p-3 text-sm" role="status">
        <CircleCheck className="mt-0.5 size-4 shrink-0 text-green-700 dark:text-green-400" aria-hidden="true" />
        <p>No violations found by the enabled rules.</p>
      </div>
    );
  }
  return <PagedTable violations={violations} numbers={numbers} info={info} selectedId={selectedId} onSelect={onSelect} />;
}

function PagedTable({ violations, numbers, info, selectedId, onSelect }: { violations: readonly Violation[]; numbers: ReadonlyMap<string, number>; info: ReadonlyMap<string, ElementInfo>; selectedId: string | null; onSelect: (elementId: string) => void }) {
  const [shown, setShown] = useState(INITIAL_ROWS);
  // A selected element must be visible in the table even if it is further down than the rows drawn so far.
  const selectedIndex = selectedId === null ? -1 : violations.findIndex((v) => v.elementId === selectedId);
  const visible = Math.max(shown, selectedIndex + 1);
  return (
    <div className="space-y-2">
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>What failed</TableHead>
          <TableHead className="text-right">Found / needed</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {violations.slice(0, visible).map((violation, index) => (
          <Row key={`${violation.ruleId}|${violation.elementId}|${index}`} violation={violation} number={numbers.get(violation.elementId)} info={info.get(violation.elementId)} selected={violation.elementId === selectedId} onSelect={onSelect} />
        ))}
      </TableBody>
    </Table>
      {visible < violations.length && (
        <Button variant="outline" size="sm" className="w-full" onClick={() => setShown(visible + MORE_ROWS)}>
          Showing {visible} of {violations.length}: show {Math.min(MORE_ROWS, violations.length - visible)} more
        </Button>
      )}
    </div>
  );
}
