import { Button } from "@/components/ui/button";

/** Placeholder: sample IFC files are added in Phase 2, the non-compliant demo model in Phase 5. */
export function SamplesPanel() {
  return (
    <div className="space-y-2">
      <Button variant="outline" className="w-full justify-start" disabled>
        Sample models
      </Button>
      <p className="text-xs text-muted-foreground">Coming in Phase 2: pick a bundled sample instead of uploading.</p>
    </div>
  );
}
