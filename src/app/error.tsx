"use client"; // Next requires error boundaries to be Client Components

import { useEffect } from "react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";

/**
 * Last line of defence: if something unexpected throws while rendering, show this instead of a blank page.
 * (Bad files and rule problems are handled long before this: they become messages in the panels.)
 * `retry` is this Next version's name for re-rendering the segment (older versions called it `reset`).
 */
export default function AppError({ error, retry }: { error: Error & { digest?: string }; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <main className="flex min-h-dvh items-center justify-center p-6">
      <Alert variant="destructive" role="alert" className="max-w-md">
        <AlertTitle>Something went wrong</AlertTitle>
        <AlertDescription>
          <p>The app hit an unexpected problem. Your IFC file was not uploaded anywhere. You can try again, or reload the page.</p>
          <Button variant="outline" size="sm" className="mt-3" onClick={() => retry()}>
            Try again
          </Button>
        </AlertDescription>
      </Alert>
    </main>
  );
}
