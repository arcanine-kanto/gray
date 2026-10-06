import type { LoadedIfc } from "@/lib/ifc/load-ifc";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

const metres = (mm: number) => `${(mm / 1000).toFixed(1)} m`;
const ms = (value: number) => `${Math.round(value)} ms`;

/** Facts about the loaded model: proves the file was read correctly (Phase 3 extends this with extracted building data). */
export function ModelSummary({ result }: { result: LoadedIfc }) {
  const { stats, bounds } = result;
  const size = bounds.max.map((v, i) => v - bounds.min[i]);
  const rows: [string, string][] = [
    ["File", result.fileName],
    ["Schema", result.schema],
    ["Drawable elements", stats.elementCount.toLocaleString()],
    ["Triangles", stats.triangleCount.toLocaleString()],
    ["Size (W × D × H)", `${metres(size[0])} × ${metres(size[1])} × ${metres(size[2])}`],
    ["Parse / geometry / data time", `${ms(stats.parseMs)} / ${ms(stats.geometryMs)} / ${ms(stats.extractMs)}`],
  ];
  const types = Object.entries(stats.countsByType).sort((a, b) => b[1] - a[1]);

  return (
    <div className="space-y-4">
      <dl className="space-y-1.5 text-sm">
        {rows.map(([label, value]) => (
          <div key={label} className="flex justify-between gap-3">
            <dt className="text-muted-foreground">{label}</dt>
            <dd className="truncate text-right font-medium" title={value}>
              {value}
            </dd>
          </div>
        ))}
      </dl>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>IFC type</TableHead>
            <TableHead className="text-right">Count</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {types.map(([type, count]) => (
            <TableRow key={type}>
              <TableCell>{type}</TableCell>
              <TableCell className="text-right">{count}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
