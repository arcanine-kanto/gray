"use client";

import { useId, useState } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { ProjectInfo } from "@/lib/domain/project";
import { displayProjectField, parseProjectField, PLINTH_CLEARANCE_FIELD, PROJECT_FIELDS, type ProjectField } from "@/lib/project-fields";

interface ProjectPanelProps {
  project: ProjectInfo;
  /** Labels of fields filled from the IFC file's Pset_SiteCommon, to say where those numbers came from. */
  prefilled: readonly string[];
  /** Changing it re-mounts the fields so they show `project` again (after a prefill from a newly loaded file). */
  resetNonce: number;
  onChange: <Key extends keyof ProjectInfo>(key: Key, value: ProjectInfo[Key]) => void;
}

/**
 * Plot facts the IFC file usually lacks (plot area, permissible FSI, height limits). All optional: a plot rule that needs a
 * missing value says "could not check" and names the field, instead of guessing.
 */
export function ProjectPanel({ project, prefilled, resetNonce, onChange }: ProjectPanelProps) {
  const datumId = useId();
  return (
    <div className="space-y-4">
      <div className="space-y-1">
        <Label htmlFor={datumId} className="text-sm font-normal">Plinth reference level</Label>
        <select
          id={datumId}
          className="border-input dark:bg-input/30 focus-visible:ring-ring/50 h-9 w-full rounded-md border bg-transparent px-2 text-sm focus-visible:ring-[3px]"
          value={project.plinthDatum ?? ""}
          onChange={({ target: { value } }) => onChange("plinthDatum",
            value === "ground" || value === "high-flood" ? value : null)}
        >
          <option value="">Select a reference level</option>
          <option value="ground">Surrounding ground</option>
          <option value="high-flood">High flood level</option>
        </select>
        <p className="text-xs text-muted-foreground">Use high flood level in flood-prone areas.</p>
      </div>
      {project.plinthDatum && (
        <ProjectFieldInput key={`${project.plinthDatum}|${resetNonce}`} field={PLINTH_CLEARANCE_FIELD}
          value={project.plinthClearanceMm ?? null} onChange={(value) => onChange("plinthClearanceMm", value)} />
      )}
      <details className="space-y-4">
        <summary className="cursor-pointer text-sm font-medium">FSI, coverage and building height inputs</summary>
        {prefilled.length > 0 && <p className="text-xs text-muted-foreground">Filled in from the IFC file: {prefilled.join(", ")}.</p>}
        {PROJECT_FIELDS.map((field) => (
          <ProjectFieldInput key={`${field.key}|${resetNonce}`} field={field} value={project[field.key] ?? null} onChange={(value) => onChange(field.key, value)} />
        ))}
      </details>
    </div>
  );
}

/** Keeps what is being typed in its own state and passes a value upward only when it is valid (as ParamField does). */
function ProjectFieldInput({ field, value, onChange }: { field: ProjectField; value: number | null; onChange: (value: number | null) => void }) {
  const id = useId();
  const helpId = `${id}-help`;
  const errorId = `${id}-error`;
  const [draft, setDraft] = useState(() => displayProjectField(value, field));
  const [error, setError] = useState<string | null>(null);
  const describedBy = [helpId, error ? errorId : null].filter(Boolean).join(" ");

  return (
    <div className="space-y-1">
      <Label htmlFor={id} className="text-sm leading-snug font-normal">
        {field.label}
      </Label>
      <div className="flex items-center gap-2">
        <Input
          id={id}
          inputMode="decimal"
          className="max-w-28 tabular-nums"
          value={draft}
          placeholder="—"
          aria-invalid={error !== null}
          aria-describedby={describedBy}
          onChange={(event) => {
            setDraft(event.target.value);
            const result = parseProjectField(event.target.value, field);
            if (result.ok) {
              setError(null);
              onChange(result.value);
            } else {
              setError(result.error); // keep the last valid value in the rules
            }
          }}
        />
        {field.unit && <span className="text-sm text-muted-foreground">{field.unit}</span>}
      </div>
      {error && (
        <p id={errorId} role="alert" className="text-xs text-destructive">
          {error} The previous value is still in use.
        </p>
      )}
      <p id={helpId} className="text-xs text-muted-foreground">
        {field.help}
      </p>
    </div>
  );
}
