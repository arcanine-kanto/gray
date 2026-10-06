import { Loader2 } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";

/** Centre-panel loading state: current step plus a progress bar. */
export function LoadingState({ label, percent, fileName, onCancel }: { label: string; percent: number; fileName?: string; onCancel?: () => void }) {
  return (
    <div className="flex h-full min-h-72 flex-col items-center justify-center gap-4 p-6 text-center" role="status" aria-live="polite">
      <Loader2 className="size-8 animate-spin text-muted-foreground" aria-hidden="true" />
      <div className="space-y-1">
        <h2 className="text-lg font-semibold">{label}</h2>
        {fileName && <p className="max-w-xs truncate text-sm text-muted-foreground">{fileName}</p>}
      </div>
      <Progress value={percent} className="w-64" aria-label="Loading progress" />
      {onCancel && (
        <Button variant="outline" size="sm" onClick={onCancel}>
          Cancel
        </Button>
      )}
    </div>
  );
}

/** Centre-panel error state. The message is already user-friendly (see IfcLoadError). */
export function ErrorState({ message }: { message: string }) {
  return (
    <div className="flex h-full min-h-72 items-center justify-center p-6">
      <Alert variant="destructive" role="alert" className="max-w-md">
        <AlertTitle>Could not load this model</AlertTitle>
        <AlertDescription>
          <p>{message}</p>
          <p className="mt-2">Try another file or one of the samples.</p>
        </AlertDescription>
      </Alert>
    </div>
  );
}
