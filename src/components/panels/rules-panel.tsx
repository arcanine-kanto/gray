"use client";

import { RotateCcw } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { describeClause, type ParamValue, type RuleDefinition } from "@/lib/rules";
import { ParamField } from "./param-field";

export interface RuleStatus {
  violations: number;
  checked: number;
  skipped: number;
  error: string | null;
  /** The rule could not run until a value is entered under Project details. */
  needsProjectDetails: boolean;
}

/** Element rules look at doors, rooms and stairs; plot rules at the building on its plot. Shown as two groups so the difference is visible. */
const GROUPS = [
  { title: "Rooms, doors and stairs", plot: false, note: null },
  { title: "Whole building on its plot", plot: true, note: "Uses the values under Project details." },
] as const;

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

/** The rule list, in two groups: an on/off switch per rule and, under "Settings", its editable thresholds. Results update as soon as a value changes. */
export function RulesPanel({ rules, statuses, resetNonce, onToggle, onParamChange, onReset }: RulesPanelProps) {
  return (
    <div className="space-y-4">
      {GROUPS.map((group) => {
        const members = rules.filter((rule) => rule.verified && (rule.category === "planning") === group.plot);
        if (members.length === 0) return null;
        return (
          <section key={group.title} aria-label={group.title} className="space-y-2">
            <div>
              <h3 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">{group.title}</h3>
              {group.note && <p className="text-xs text-muted-foreground">{group.note}</p>}
            </div>
            <RuleList rules={members} statuses={statuses} resetNonce={resetNonce} onToggle={onToggle} onParamChange={onParamChange} />
          </section>
        );
      })}
      <details className="space-y-2">
        <summary className="cursor-pointer text-sm font-medium">Optional checks with placeholder limits</summary>
        <p className="text-xs text-muted-foreground">Enable these for custom screening after checking the limits for your project.</p>
        <RuleList rules={rules.filter((rule) => !rule.verified)} statuses={statuses} resetNonce={resetNonce}
          onToggle={onToggle} onParamChange={onParamChange} />
      </details>
      <Button variant="outline" size="sm" className="w-full" onClick={onReset}>
        <RotateCcw className="size-4" aria-hidden="true" />
        Reset all rules to defaults
      </Button>
    </div>
  );
}

function RuleList({ rules, statuses, resetNonce, onToggle, onParamChange }: Omit<RulesPanelProps, "onReset">) {
  return (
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
                  <Badge variant="outline">{rule.verified ? "UDCPR · Jan 2025" : "Placeholder"}</Badge>
                  {!rule.enabled ? (
                    <span>Off</span>
                  ) : status?.error ? (
                    <span className="text-destructive">Could not run</span>
                  ) : status?.needsProjectDetails ? (
                    <span>Needs project details</span>
                  ) : status ? (
                    <span>
                      {status.checked} checked · {status.violations} finding{status.violations === 1 ? "" : "s"}
                      {status.skipped > 0 && ` · ${status.skipped} need review`}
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
                {!rule.verified && rule.paramMeta.map((meta) => (
                  <ParamField
                    key={`${rule.id}|${meta.key}|${resetNonce}`}
                    meta={meta}
                    value={rule.params[meta.key]}
                    onChange={(value) => onParamChange(rule.id, meta.key, value)}
                  />
                ))}
                <p className="text-xs text-muted-foreground">Code reference: {describeClause(rule.clauseRef).text}</p>
              </div>
            </details>
          </li>
        );
      })}
    </ul>
  );
}
