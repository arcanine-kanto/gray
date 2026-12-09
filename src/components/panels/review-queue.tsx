"use client";

import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ACTION_LABELS, type ReviewAction, type ReviewItem } from "@/lib/review-queue";

const badges: Record<ReviewAction, string> = {
  fix: "border-red-600/30 bg-red-600/10 text-red-800 dark:text-red-300",
  verify: "border-amber-600/30 bg-amber-600/10 text-amber-900 dark:text-amber-200",
  missing: "border-sky-700/30 bg-sky-600/10 text-sky-900 dark:text-sky-200",
};

export function ReviewQueue({ items, numbers, canLocate, onLocate, onOpenRooms }: {
  items: readonly ReviewItem[];
  numbers: ReadonlyMap<string, number>;
  canLocate: (id: string) => boolean;
  onLocate: (id: string) => void;
  onOpenRooms: () => void;
}) {
  const [filter, setFilter] = useState<ReviewAction | "all">("all");
  const [limit, setLimit] = useState(25);
  const visible = filter === "all" ? items : items.filter((item) => item.action === filter);

  return (
    <section aria-label="Review queue" className="space-y-3">
      <label className="flex items-center justify-between gap-2 text-sm font-medium">
        Review queue
        <select value={filter} onChange={(event) => { setFilter(event.target.value as typeof filter); setLimit(25); }}
          className="border-input bg-background h-8 min-w-0 rounded-md border px-2 text-xs">
          <option value="all">All actions ({items.length})</option>
          {Object.entries(ACTION_LABELS).map(([key, label]) => (
            <option key={key} value={key}>{label} ({items.filter((item) => item.action === key).length})</option>
          ))}
        </select>
      </label>
      {visible.length === 0 && <p className="text-sm text-muted-foreground">No items in this view. Check coverage before closing the review.</p>}
      <ol className="space-y-2">
        {visible.slice(0, limit).map((item, index) => (
          <li key={index} className="space-y-2 rounded-lg border p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Badge variant="outline" className={badges[item.action]}>{ACTION_LABELS[item.action]}</Badge>
              {item.elementId && canLocate(item.elementId) && (
                <Button size="xs" variant="ghost" onClick={() => onLocate(item.elementId!)} aria-label={`Locate ${item.element}`}>Locate</Button>
              )}
            </div>
            <div>
              <p className="break-words text-sm font-medium">
                {item.elementId && numbers.has(item.elementId) && <span className="mr-1.5 rounded-sm bg-muted px-1 font-mono">{numbers.get(item.elementId)}</span>}
                {item.element}
              </p>
              <p className="text-xs text-muted-foreground">{[item.where, item.rule].filter(Boolean).join(" · ")}</p>
            </div>
            <p className="text-xs font-medium">{item.evidence}</p>
            <p className="text-xs text-muted-foreground">{item.clause}</p>
            <p className="text-sm">{item.instruction}</p>
            {item.open === "rooms" && <Button variant="outline" size="xs" onClick={onOpenRooms}>Open Rooms</Button>}
            {item.open === "project" && <a href="#project-details" className="text-sm font-medium underline underline-offset-2">Open Project details</a>}
          </li>
        ))}
      </ol>
      {visible.length > limit && <Button size="sm" variant="outline" onClick={() => setLimit(limit + 25)}>Show more actions</Button>}
    </section>
  );
}
