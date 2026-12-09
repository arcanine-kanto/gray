import { useMemo } from "react";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { ProjectInfo } from "@/lib/domain/project";
import type { BuildingModel } from "@/lib/domain/types";
import { builtUpArea, computeBuildingFigures } from "@/lib/rules/building-figures";
import { formatArea, formatMm } from "@/lib/rules/format";

const METHOD_TEXT = {
  slabs: "Floor areas are the area covered by each storey's floor slabs (overlapping finish layers counted once). Gross: walls, shafts and balconies are included.",
  rooms: "The file has no typed floor slabs, so floor areas are the sum of room areas (roof, void and shaft rooms left out). This leaves out the walls, so it understates.",
  none: "The model has neither typed floor slabs nor rooms, so floor area cannot be measured.",
} as const;

/**
 * The whole-building numbers the plot rules use, measured from the model, so an architect can compare them with their own area
 * statement. Shown even when the plot rules are off. All are estimates; the text says how each was measured.
 */
export function BuildingFigures({ building, project }: { building: BuildingModel; project: ProjectInfo }) {
  const figures = useMemo(() => computeBuildingFigures(building), [building]);
  const aboveGround = builtUpArea(figures, false);
  const plot = project.plotAreaMm2;

  return (
    <section aria-label="Building figures" className="space-y-2">
      <h3 className="text-sm font-semibold">Building figures</h3>
      <dl className="grid grid-cols-2 gap-2">
        <Figure label="Height (estimate)" value={figures.heightMm === null ? "Unknown" : formatMm(figures.heightMm)} />
        <Figure label="Built-up area, above ground" value={figures.areaMethod === "none" ? "Unknown" : formatArea(aboveGround)} />
        <Figure label="Achieved FSI" value={plot !== null && figures.areaMethod !== "none" ? (aboveGround / plot).toFixed(2) : "Enter plot area"} />
        <Figure label="Ground coverage" value={plot !== null && figures.footprintMm2 !== null ? `${((figures.footprintMm2 / plot) * 100).toFixed(1)}%` : "Enter plot area"} />
      </dl>
      <p className="text-xs text-muted-foreground">
        {figures.groundStorey
          ? `Ground storey: ${figures.groundStorey.name} (the storey whose elevation is closest to 0). Height is measured from the bottom of its walls to the highest point of the model, so it includes parapets and roof structures.`
          : "No storey has an elevation, so the ground storey and the height are unknown."}{" "}
        {METHOD_TEXT[figures.areaMethod]}
      </p>
      {figures.storeyAreas.length > 0 && (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Storey</TableHead>
              <TableHead className="text-right">Floor area</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {figures.storeyAreas.map((row) => (
              <TableRow key={row.storeyId}>
                <TableCell className="whitespace-normal">
                  {row.storeyName}
                  {row.belowGround && <span className="text-muted-foreground"> · basement</span>}
                  {row.storeyId === figures.groundStorey?.id && <span className="text-muted-foreground"> · ground</span>}
                </TableCell>
                <TableCell className="text-right tabular-nums">{formatArea(row.areaMm2)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </section>
  );
}

function Figure({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-md border p-2">
      <dd className="text-base font-semibold tabular-nums">{value}</dd>
      <dt className="text-xs text-muted-foreground">{label}</dt>
    </div>
  );
}
