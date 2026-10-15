import type { ReportIndex } from "@/lib/rules";
import type { ElementInfo } from "@/lib/element-index";

/**
 * What the rules could NOT check (missing data) and what they do not apply to. Collapsed by default; native <details> is keyboard accessible.
 * Plot checks waiting for Project details are not repeated here: the summary above asks for them directly.
 */
export function SkippedList({ index, info, onSelect }: { index: ReportIndex; info: Map<string, ElementInfo>; onSelect: (elementId: string) => void }) {
  const skipped = [...index.skipped.entries()].flatMap(([id, items]) => items.filter((item) => !item.needsProjectDetails).map((item) => ({ id, ...item })));
  const notApplicable = [...index.notApplicable.keys()];
  if (skipped.length === 0 && notApplicable.length === 0) return null;
  const nameOf = (id: string) => info.get(id)?.label ?? `#${id}`;
  return (
    <div className="space-y-2">
      {skipped.length > 0 && (
        <details className="rounded-md border p-2 text-sm">
          <summary className="cursor-pointer font-medium">Could not be checked ({skipped.length})</summary>
          <p className="mt-1 text-xs text-muted-foreground">Data was missing, so these are neither passes nor failures.</p>
          <ul className="mt-2 space-y-2">
            {skipped.map((item) => (
              <li key={`${item.id}|${item.ruleId}`}>
                <button type="button" className="text-left underline-offset-2 hover:underline focus-visible:underline" onClick={() => onSelect(item.id)}>
                  {info.get(item.id)?.label ?? item.elementName}
                  {info.get(item.id)?.where ? <span className="block text-xs text-muted-foreground no-underline">{info.get(item.id)?.where}</span> : null}
                </button>
                <span className="block text-xs text-muted-foreground">
                  {item.ruleName}: {item.reason}
                </span>
              </li>
            ))}
          </ul>
        </details>
      )}
      {notApplicable.length > 0 && (
        <details className="rounded-md border p-2 text-sm">
          <summary className="cursor-pointer font-medium">Not applicable ({notApplicable.length})</summary>
          <p className="mt-1 text-xs text-muted-foreground">A rule does not concern these (for example a bathroom for the habitable-room rule).</p>
          <ul className="mt-2 list-disc pl-4 text-xs">
            {notApplicable.map((id) => (
              <li key={id}>{nameOf(id)}</li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}
