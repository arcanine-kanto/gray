"use client";

import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { detectedRoomUse, ROOM_USE_LABELS, roomGroupName, type RoomUse, type RoomUses } from "@/lib/domain/room-use";
import type { Space } from "@/lib/domain/types";
import type { ElementInfo } from "@/lib/element-index";

const selectClass = "border-input bg-background h-8 w-full rounded-md border px-2 text-sm";

interface RoomsPanelProps {
  spaces: readonly Space[];
  roomUses: RoomUses;
  info: ReadonlyMap<string, ElementInfo>;
  canLocate: (id: string) => boolean;
  onLocate: (id: string) => void;
  onAssign: (ids: string[], use: RoomUse | null) => void;
}

function roomUseOptions() {
  return Object.entries(ROOM_USE_LABELS).map(([key, label]) => <option key={key} value={key}>{label}</option>);
}

export function RoomsPanel({ spaces, roomUses, info, canLocate, onLocate, onAssign }: RoomsPanelProps) {
  const [query, setQuery] = useState("");
  const [showAll, setShowAll] = useState(false);
  const [limit, setLimit] = useState(20);
  const detected = useMemo(() => new Map(spaces.map((space) => [space.id, detectedRoomUse(space)])), [spaces]);
  const needsUse = (id: string) => !roomUses[id] && (detected.get(id) === "unknown" || detected.get(id) === "ambiguous");
  const assignedCount = spaces.filter((space) => roomUses[space.id]).length;
  const pendingCount = spaces.filter((space) => needsUse(space.id)).length;
  const groups = new Map<string, Space[]>();
  const term = query.trim().toLowerCase();
  for (const space of spaces) {
    const label = info.get(space.id);
    if ((!showAll && !needsUse(space.id)) || !`${label?.label ?? space.name} ${label?.storeyName ?? ""}`.toLowerCase().includes(term)) continue;
    const name = roomGroupName(space) || `#${space.id}`;
    const group = groups.get(name) ?? [];
    if (group.length === 0) groups.set(name, group);
    group.push(space);
  }

  if (spaces.length === 0) {
    return <p className="text-sm text-muted-foreground">This IFC has no spaces. Export IfcSpace elements to run the room checks.</p>;
  }

  return (
    <div className="space-y-3">
      <p className="text-sm"><strong>{spaces.length}</strong> IFC spaces · <strong>{pendingCount}</strong> need a room use · <strong>{assignedCount}</strong> assigned</p>
      <p className="text-xs text-muted-foreground">Assignments update the kitchen and sanitary-room checks as you work.</p>
      <Input aria-label="Search rooms" placeholder="Search rooms or storeys" value={query}
        onChange={(event) => { setQuery(event.target.value); setLimit(20); }} />
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={showAll} onChange={(event) => { setShowAll(event.target.checked); setLimit(20); }} />
        Show all rooms, including assigned
      </label>
      {groups.size === 0 && <p className="text-sm text-muted-foreground">{pendingCount === 0 && !showAll && !term ? "No room assignments are pending." : "No rooms match this view."}</p>}
      <ul className="space-y-3">
        {[...groups].slice(0, limit).map(([name, rooms]) => {
          const title = rooms[0].roomUseLabel ?? rooms[0].name;
          const unresolved = rooms.filter((room) => needsUse(room.id));
          return (
            <li key={name} className="space-y-2 rounded-lg border p-3">
              {rooms.length > 1 && (
                <div className="space-y-2 border-b pb-2">
                  <p className="text-sm font-medium">{title} · {rooms.length} spaces</p>
                  {unresolved.length > 1 && (
                    <select aria-label={`Assign ${unresolved.length} ${title} spaces`} className={selectClass} value=""
                      onChange={(event) => onAssign(unresolved.map((room) => room.id), event.target.value as RoomUse)}>
                      <option value="" disabled>Assign all {unresolved.length} unresolved spaces</option>
                      {roomUseOptions()}
                    </select>
                  )}
                </div>
              )}
              {rooms.map((room) => {
                const label = info.get(room.id);
                const title = label?.label ?? room.name;
                const guess = detected.get(room.id);
                const automatic = guess && guess !== "unknown" && guess !== "ambiguous" ? ROOM_USE_LABELS[guess] : "Needs room use";
                return (
                  <div key={room.id} className="space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0 break-words text-sm">{title}
                        {label?.where && <span className="block text-xs text-muted-foreground">{label.where}</span>}
                      </div>
                      {canLocate(room.id) && <Button size="xs" variant="ghost" onClick={() => onLocate(room.id)} aria-label={`Locate ${title}`}>Locate</Button>}
                    </div>
                    <select aria-label={`Room use for ${title}`} className={selectClass} value={roomUses[room.id] ?? ""}
                      onChange={(event) => onAssign([room.id], (event.target.value || null) as RoomUse | null)}>
                      <option value="">IFC label · {automatic}</option>
                      {roomUseOptions()}
                    </select>
                  </div>
                );
              })}
            </li>
          );
        })}
      </ul>
      {groups.size > limit && <Button size="sm" variant="outline" onClick={() => setLimit(limit + 20)}>Show more rooms</Button>}
    </div>
  );
}
