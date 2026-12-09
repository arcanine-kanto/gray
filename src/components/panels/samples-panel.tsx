"use client";

import { Button } from "@/components/ui/button";
import { formatBytes } from "@/lib/file-validation";
import { SAMPLES, sampleUrl, type SampleModel } from "@/lib/samples";
import type { SelectedFile } from "./upload-panel";

interface SamplesPanelProps {
  disabled: boolean;
  onPick: (file: SelectedFile, scenario: SampleModel["scenario"]) => void;
  onError: (message: string) => void;
}

/** The bundled demo model. Picking it downloads it from our own site (static file) and loads it like an upload. */
export function SamplesPanel({ disabled, onPick, onError }: SamplesPanelProps) {
  async function pick(sample: SampleModel) {
    try {
      const response = await fetch(sampleUrl(sample));
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const blob = await response.blob();
      const file = new File([blob], sample.file, { type: "application/octet-stream" });
      onPick({ file, name: sample.file, size: file.size }, sample.scenario);
    } catch {
      onError(`Could not download the sample "${sample.name}". Check your connection and try again.`);
    }
  }

  return (
    <div className="space-y-2">
      <h3 className="text-xs font-medium text-muted-foreground">Or try the demo</h3>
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
      <p className="text-xs text-muted-foreground">
        <a href="/samples/LICENSES.md" target="_blank" rel="noreferrer" className="underline underline-offset-2 hover:text-foreground">
          Demo model sources and licences
        </a>
      </p>
    </div>
  );
}
