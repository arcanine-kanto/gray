"use client";

import { RotateCcw } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import type { ParamValue, RuleDefinition } from "@/lib/rules";
import { ParamField } from "./param-field";

export interface RuleStatus {
  violations: number;
  error: string | null;
}

interface RulesPanelProps {
  rules: readonly RuleDefinition[];
  /** What each rule found in the current model, or null before a model is loaded. */
  statuses: ReadonlyMap<string, RuleStatus> | null;
  /** Changes when the rules are reset, so every field re-reads its stored value. */
  resetNonce: number;
  onToggle: (ruleId: string, enabled: boolean) => void;
  onParamChange: (ruleId: string, key: string, value: ParamValue) => void;
  onReset: () => void;
}

/** The rule list: an on/off switch per rule and, under "Settings", its editable thresholds. Results update as soon as a value changes. */
export function RulesPanel({ rules, statuses, resetNonce, onToggle, onParamChange, onReset }: RulesPanelProps) {
  return (
    <div className="space-y-3">
      <ul className="space-y-2">
        {rules.map((rule) => {
          const status = statuses?.get(rule.id);
          const switchId = `rule-enabled-${rule.id}`;
          return (
            <li key={rule.id} className="rounded-md border p-2">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0 space-y-0.5">
                  <Label htmlFor={switchId} className="text-sm leading-snug font-medium">
                    {rule.name}
                  </Label>
                  <p className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                    {!rule.verified && <Badge variant="outline">Placeholder</Badge>}
                    {!rule.enabled ? (
                      <span>Off</span>
                    ) : status?.error ? (
                      <span className="text-destructive">Could not run</span>
                    ) : status ? (
                      <span>
                        {status.violations} violation{status.violations === 1 ? "" : "s"}
                      </span>
                    ) : null}
                  </p>
                </div>
                <Switch id={switchId} checked={rule.enabled} onCheckedChange={(checked) => onToggle(rule.id, checked)} />
              </div>

              <details className="mt-2 text-sm">
                <summary className="cursor-pointer text-xs font-medium text-muted-foreground hover:text-foreground">Settings</summary>
                <div className="mt-3 space-y-4">
                  <p className="text-xs text-muted-foreground">{rule.description}</p>
                  {rule.paramMeta.map((meta) => (
                    <ParamField
                      key={`${rule.id}|${meta.key}|${resetNonce}`}
                      meta={meta}
                      value={rule.params[meta.key]}
                      onChange={(value) => onParamChange(rule.id, meta.key, value)}
                    />
                  ))}
                  <p className="text-xs text-muted-foreground">Clause: {rule.clauseRef}</p>
                </div>
              </details>
            </li>
          );
        })}
      </ul>
      <Button variant="outline" size="sm" className="w-full" onClick={onReset}>
        <RotateCcw className="size-4" aria-hidden="true" />
        Reset all rules to defaults
      </Button>
    </div>
  );
}
