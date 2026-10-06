"use client";

import { Building2 } from "lucide-react";
import { useState, type ReactNode } from "react";
import { ResultsPanel } from "@/components/panels/results-panel";
import { RulesPanel } from "@/components/panels/rules-panel";
import { SamplesPanel } from "@/components/panels/samples-panel";
import { UploadPanel, type SelectedFile } from "@/components/panels/upload-panel";
import { ViewerEmptyState } from "@/components/panels/viewer-empty-state";
import { ThemeToggle } from "@/components/theme-toggle";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Separator } from "@/components/ui/separator";

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-3">
      <h2 className="text-sm font-semibold">{title}</h2>
      {children}
    </section>
  );
}

/**
 * Top-level layout: left (inputs + rules) | centre (3D viewer) | right (results).
 * Stacks vertically on narrow screens. Holds the only page-level state: the chosen file.
 */
export function AppShell() {
  const [selected, setSelected] = useState<SelectedFile | null>(null);

  return (
    <div className="flex min-h-dvh flex-col lg:h-dvh">
      <header className="flex h-14 shrink-0 items-center justify-between border-b px-4">
        <div className="flex items-center gap-2">
          <Building2 className="size-5" aria-hidden="true" />
          <h1 className="text-base font-semibold">BIM Code Compliance Checker</h1>
          <span className="hidden text-sm text-muted-foreground sm:inline">Maharashtra (UDCPR 2020)</span>
        </div>
        <ThemeToggle />
      </header>

      <main className="grid flex-1 grid-cols-1 lg:min-h-0 lg:grid-cols-[320px_minmax(0,1fr)_360px]">
        <aside aria-label="Model and rules" className="border-b lg:min-h-0 lg:border-r lg:border-b-0">
          <ScrollArea className="h-full">
            <div className="space-y-6 p-4">
              <Section title="1. Model">
                <UploadPanel selected={selected} onSelect={setSelected} onClear={() => setSelected(null)} />
                <Separator />
                <SamplesPanel />
              </Section>
              <Separator />
              <Section title="2. Rules">
                <RulesPanel />
              </Section>
            </div>
          </ScrollArea>
        </aside>

        <section aria-label="3D viewer" className="min-h-72 border-b lg:min-h-0 lg:border-b-0">
          <ViewerEmptyState fileName={selected?.name ?? null} />
        </section>

        <aside aria-label="Results" className="lg:min-h-0 lg:border-l">
          <ScrollArea className="h-full">
            <div className="space-y-3 p-4">
              <Section title="3. Results">
                <ResultsPanel />
              </Section>
            </div>
          </ScrollArea>
        </aside>
      </main>
    </div>
  );
}
