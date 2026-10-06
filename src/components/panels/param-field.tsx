"use client";

import { useId, useState } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
  displayUnit,
  formatWordList,
  isNumericKind,
  parseNumberInput,
  parseWordList,
  toDisplay,
  type ParamMeta,
  type ParamValue,
} from "@/lib/rules";

interface ParamFieldProps {
  meta: ParamMeta;
  value: ParamValue;
  onChange: (value: ParamValue) => void;
}

/**
 * One editable parameter, generated from its ParamMeta (so a new rule needs no new UI code).
 * A number field keeps what the user is typing in its own state and only passes a value upward when it is valid,
 * so a half-typed "9." never reaches the rules. Re-mount it (change its `key`) to reset it to the stored value.
 */
export function ParamField({ meta, value, onChange }: ParamFieldProps) {
  const id = useId();
  const helpId = `${id}-help`;
  const errorId = `${id}-error`;
  const [draft, setDraft] = useState(() => {
    if (isNumericKind(meta.kind) && typeof value === "number") return String(toDisplay(meta.kind, value));
    if (meta.kind === "text-list" && Array.isArray(value)) return formatWordList(value);
    return "";
  });
  const [error, setError] = useState<string | null>(null);

  if (meta.kind === "boolean") {
    return (
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 space-y-0.5">
          <Label htmlFor={id} className="text-sm leading-snug font-normal">
            {meta.label}
          </Label>
          {meta.help && (
            <p id={helpId} className="text-xs text-muted-foreground">
              {meta.help}
            </p>
          )}
        </div>
        <Switch id={id} checked={value === true} onCheckedChange={(checked) => onChange(checked)} aria-describedby={meta.help ? helpId : undefined} />
      </div>
    );
  }

  const describedBy = [meta.help ? helpId : null, error ? errorId : null].filter(Boolean).join(" ") || undefined;

  if (meta.kind === "text-list") {
    return (
      <div className="space-y-1">
        <Label htmlFor={id} className="text-sm leading-snug font-normal">
          {meta.label}
        </Label>
        <Input
          id={id}
          value={draft}
          aria-describedby={describedBy}
          onChange={(event) => {
            setDraft(event.target.value);
            onChange(parseWordList(event.target.value));
          }}
        />
        <p id={helpId} className="text-xs text-muted-foreground">
          Separate words with commas. {meta.help}
        </p>
      </div>
    );
  }

  // number-like: mm, mm2 (shown as m²), ratio (shown as %), count, number
  const unit = isNumericKind(meta.kind) ? displayUnit(meta.kind) : "";
  return (
    <div className="space-y-1">
      <Label htmlFor={id} className="text-sm leading-snug font-normal">
        {meta.label}
      </Label>
      <div className="flex items-center gap-2">
        <Input
          id={id}
          inputMode="decimal"
          className="max-w-28 tabular-nums"
          value={draft}
          aria-invalid={error !== null}
          aria-describedby={describedBy}
          onChange={(event) => {
            const text = event.target.value;
            setDraft(text);
            if (!isNumericKind(meta.kind)) return;
            const result = parseNumberInput(text, { ...meta, kind: meta.kind });
            if (result.ok) {
              setError(null);
              onChange(result.value);
            } else {
              setError(result.error); // keep the last valid value in the rules; do not apply this one
            }
          }}
        />
        {unit && <span className="text-sm text-muted-foreground">{unit}</span>}
      </div>
      {error && (
        <p id={errorId} role="alert" className="text-xs text-destructive">
          {error} The previous value is still in use.
        </p>
      )}
      {meta.help && (
        <p id={helpId} className="text-xs text-muted-foreground">
          {meta.help}
        </p>
      )}
    </div>
  );
}
