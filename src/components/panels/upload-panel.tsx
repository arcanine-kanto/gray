"use client";

import { FileBox, Upload, X } from "lucide-react";
import { useId, useState, type DragEvent } from "react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { checkIfcFile, formatBytes } from "@/lib/file-validation";
import { cn } from "@/lib/utils";

export interface SelectedFile {
  file: File;
  name: string;
  size: number;
}

interface UploadPanelProps {
  selected: SelectedFile | null;
  onSelect: (file: SelectedFile) => void;
  onClear: () => void;
  disabled?: boolean;
}

/**
 * Picks an IFC file from disk (button, keyboard or drag-and-drop).
 * The file is only read in the browser: here we look at its first 64 bytes to sanity-check it.
 */
export function UploadPanel({ selected, onSelect, onClear, disabled }: UploadPanelProps) {
  const inputId = useId();
  const [error, setError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);

  async function handleFile(file: File) {
    // Only the first 64 bytes are read here; the full file is parsed later (Phase 2).
    const header = await file.slice(0, 64).text();
    const check = checkIfcFile({ name: file.name, size: file.size }, header);
    if (!check.ok) {
      setError(check.error);
      return;
    }
    setError(null);
    onSelect({ file, name: file.name, size: file.size });
  }

  function handleDrop(event: DragEvent<HTMLLabelElement>) {
    event.preventDefault();
    setDragging(false);
    const file = event.dataTransfer.files?.[0];
    if (!disabled && file) void handleFile(file);
  }

  return (
    <div className="space-y-3">
      {/* The real <input> is visually hidden but focusable: Tab to it, press Space/Enter to open the picker.
          The <label> around it is the visible drop zone and shows the focus ring (has-[:focus-visible]). */}
      <label
        htmlFor={inputId}
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={handleDrop}
        className={cn(
          "flex cursor-pointer flex-col items-center gap-2 rounded-lg border-2 border-dashed p-6 text-center transition-colors",
          "hover:bg-accent has-[:focus-visible]:ring-[3px] has-[:focus-visible]:ring-ring/50",
          dragging && "border-primary bg-accent",
        )}
      >
        <Upload className="size-6 text-muted-foreground" aria-hidden="true" />
        <span className="text-sm font-medium">Choose an IFC file</span>
        <span className="text-xs text-muted-foreground">or drag and drop it here</span>
        <input
          id={inputId}
          type="file"
          accept=".ifc"
          disabled={disabled}
          className="sr-only"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) void handleFile(file);
            e.target.value = ""; // allow choosing the same file again after clearing
          }}
        />
      </label>

      <p className="text-xs text-muted-foreground">
        Your file stays on this device. It is never uploaded to a server.
      </p>

      {error && (
        <Alert variant="destructive" role="alert">
          <AlertTitle>Cannot use this file</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      {selected && (
        <div className="flex items-center gap-3 rounded-lg border p-3">
          <FileBox className="size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium" title={selected.name}>
              {selected.name}
            </p>
            <p className="text-xs text-muted-foreground">{formatBytes(selected.size)}</p>
          </div>
          <Button variant="ghost" size="icon" aria-label={`Remove ${selected.name}`} onClick={onClear} disabled={disabled}>
            <X className="size-4" aria-hidden="true" />
          </Button>
        </div>
      )}
    </div>
  );
}
