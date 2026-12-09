import { useEffect, useRef, useState } from "react";
import { Crosshair, Search, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { ElementInfo } from "@/lib/element-index";
import { friendlyType } from "@/lib/rules";

export function ModelExplorer({ elements, onLocate, onClose }: {
  elements: readonly ElementInfo[];
  onLocate: (id: string) => void;
  onClose: () => void;
}) {
  const [query, setQuery] = useState("");
  const [floor, setFloor] = useState("");
  const searchInput = useRef<HTMLInputElement>(null);
  useEffect(() => { searchInput.current?.focus({ preventScroll: true }); }, []);
  const storeys = [...new Set(elements.flatMap((element) => element.storeyName ? [element.storeyName] : []))];
  const tokens = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const matches = elements.filter((element) => {
    if (floor && element.storeyName !== floor) return false;
    const haystack = [element.label, friendlyType(element.ifcType), element.where, element.id, element.ifcGlobalId].join(" ").toLowerCase();
    return tokens.every((word) => haystack.includes(word));
  });

  return (
    <section aria-label="Find model elements" className="absolute left-3 top-3 z-20 w-[calc(100%-1.5rem)] max-w-80 space-y-2 rounded-xl border bg-background p-3 shadow-lg">
      <div className="flex items-center justify-between">
        <h3 className="flex items-center gap-2 text-sm font-semibold"><Search className="size-4" aria-hidden="true" />Find an element</h3>
        <Button variant="ghost" size="icon-sm" aria-label="Close element search" onClick={onClose}><X aria-hidden="true" /></Button>
      </div>
      <Input ref={searchInput} aria-label="Search model elements" placeholder="Search by room, type or ID" value={query} onChange={(event) => setQuery(event.target.value)} />
      {storeys.length > 1 && (
        <select className="h-8 w-full rounded-md border bg-background px-2 text-sm" aria-label="Filter elements by storey" value={floor} onChange={(event) => setFloor(event.target.value)}>
          <option value="">All storeys</option>
          {storeys.map((name) => <option key={name} value={name}>{name}</option>)}
        </select>
      )}
      <p role="status" className="text-xs text-muted-foreground">
        {matches.length === 0 ? "No matching elements." : matches.length > 12 ? `Showing 12 of ${matches.length} matches` : `${matches.length} ${matches.length === 1 ? "match" : "matches"}`}
      </p>
      <ul className="max-h-[min(13rem,38dvh)] overflow-y-auto">
        {matches.slice(0, 12).map((element) => (
          <li key={element.id}>
            <button type="button" className="flex w-full items-center justify-between gap-2 rounded-md px-2 py-1.5 text-left text-sm hover:bg-muted focus-visible:ring-2"
              onClick={() => onLocate(element.id)}>
              <span className="min-w-0">
                <span className="block truncate font-medium">{element.label}</span>
                <span className="block truncate text-xs text-muted-foreground">{[friendlyType(element.ifcType), element.storeyName].filter(Boolean).join(" · ")}</span>
              </span>
              <Crosshair className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
