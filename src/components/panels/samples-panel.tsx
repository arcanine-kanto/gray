"use client";

import { Button } from "@/components/ui/button";
import { formatBytes } from "@/lib/file-validation";
import { SAMPLES, sampleUrl, type SampleModel } from "@/lib/samples";
import type { SelectedFile } from "./upload-panel";

interface SamplesPanelProps {
  disabled: boolean;
  onPick: (file: SelectedFile) => void;
  onError: (message: string) => void;
  /** Load the built-in non-compliant mock house (no IFC file involved). */
  onDemo: () => void;
}

/** Lists the bundled sample models. Picking one downloads it from our own site (static file) and loads it like an upload. */
export function SamplesPanel({ disabled, onPick, onError, onDemo }: SamplesPanelProps) {
  async function pick(sample: SampleModel) {
    try {
      const response = await fetch(sampleUrl(sample));
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const blob = await response.blob();
      const file = new File([blob], sample.file, { type: "application/octet-stream" });
      onPick({ file, name: sample.file, size: file.size });
    } catch {
      onError(`Could not download the sample "${sample.name}". Check your connection and try again.`);
    }
  }

  return (
    <div className="space-y-2">
      <h3 className="text-xs font-medium text-muted-foreground">Or try a demo or sample model</h3>
      <Button className="h-auto w-full flex-col items-start gap-0.5 py-2 text-left whitespace-normal" disabled={disabled} onClick={onDemo}>
        <span className="text-sm font-medium">Demo: non-compliant house</span>
        <span className="text-xs font-normal opacity-90">A mock building with planted defects: always shows violations.</span>
      </Button>
      <ul className="space-y-2">
        {SAMPLES.map((sample) => (
          <li key={sample.id}>
            <Button
              variant="outline"
              className="h-auto w-full flex-col items-start gap-0.5 py-2 text-left whitespace-normal"
              disabled={disabled}
              onClick={() => void pick(sample)}
            >
              <span className="text-sm font-medium">{sample.name}</span>
              <span className="text-xs font-normal text-muted-foreground">{sample.description}</span>
              <span className="text-xs font-normal text-muted-foreground">
                {sample.schema} · {formatBytes(sample.sizeBytes)}
              </span>
            </Button>
          </li>
        ))}
      </ul>
      <p className="text-xs text-muted-foreground">Sample licences and sources: /samples/LICENSES.md</p>
    </div>
  );
}
