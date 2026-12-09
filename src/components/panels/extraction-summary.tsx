import { AlertTriangle, CheckCircle2, CircleSlash, Info } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { BuildingModel, ExtractionReport, MissingField } from "@/lib/domain/types";

const COUNT_LABELS: [string, string][] = [
  ["IfcBuildingStorey", "Storeys"],
  ["IfcSpace", "Rooms (spaces)"],
  ["IfcDoor", "Doors"],
  ["IfcWindow", "Windows"],
  ["IfcStairFlight", "Stair flights"],
  ["IfcWall", "Walls"],
  ["IfcSlab", "Slabs"],
];

/** Status is shown as an icon AND a word, never colour alone. */
function Status({ row }: { row: MissingField }) {
  const present = row.total - row.missing;
  if (row.missing === 0) {
    return (
      <span className="inline-flex items-center gap-1">
        <CheckCircle2 className="size-4 text-green-700 dark:text-green-400" aria-hidden="true" />
        <span>
          {present}/{row.total}
          <span className="sr-only"> present, complete</span>
        </span>
      </span>
    );
  }
  const none = present === 0;
  const Icon = none ? CircleSlash : AlertTriangle;
  return (
    <span className="inline-flex items-center gap-1">
      <Icon className={none ? "size-4 text-red-700 dark:text-red-400" : "size-4 text-amber-700 dark:text-amber-400"} aria-hidden="true" />
      <span>
        {present}/{row.total}
        <span className="sr-only">{none ? " present, all missing" : " present, some missing"}</span>
      </span>
    </span>
  );
}

/** What was extracted from the IFC file, and what the file did not contain. */
export function ExtractionSummary({ building, report }: { building: BuildingModel; report: ExtractionReport }) {
  const { units } = building;
  const unitText = units.lengthAssumed
    ? "not declared (assumed metres)"
    : units.lengthToMm === 1
      ? "millimetre"
      : units.lengthToMm === 1000
        ? "metre"
        : `${units.lengthToMm} mm per unit`;

  return (
    <div className="space-y-5">
      <section aria-label="Element counts">
        <h3 className="mb-2 text-sm font-semibold">Elements found</h3>
        <dl className="grid grid-cols-2 gap-2">
          {COUNT_LABELS.map(([key, label]) => (
            <div key={key} className="rounded-md border p-2">
              <dd className="text-xl font-semibold tabular-nums">{report.counts[key] ?? 0}</dd>
              <dt className="text-xs text-muted-foreground">{label}</dt>
            </div>
          ))}
        </dl>
        <p className="mt-2 text-xs text-muted-foreground">
          Project: {building.projectName} · Length unit in file: {unitText}
        </p>
      </section>

      {report.notes.length > 0 && (
        <Alert>
          <Info className="size-4" aria-hidden="true" />
          <AlertTitle>Data quality notes</AlertTitle>
          <AlertDescription>
            <ul className="list-disc space-y-1 pl-4">
              {report.notes.map((note) => (
                <li key={note}>{note}</li>
              ))}
            </ul>
          </AlertDescription>
        </Alert>
      )}

      <section aria-label="Missing data">
        <h3 className="mb-1 text-sm font-semibold">Data the file provides</h3>
        <p className="mb-2 text-xs text-muted-foreground">
          How many elements have each value. Missing values are never guessed: rules use measured geometry instead when they can, and say so.
        </p>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Element / field</TableHead>
              <TableHead className="text-right">Present</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {report.missing.map((row) => (
              <TableRow key={`${row.entity}|${row.field}`}>
                <TableCell className="whitespace-normal">
                  <span className="text-muted-foreground">{row.entity.replace(/^Ifc/, "")}</span> {row.field}
                </TableCell>
                <TableCell className="text-right">
                  <Status row={row} />
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </section>
    </div>
  );
}
