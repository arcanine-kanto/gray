import { TriangleAlert } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import type { RuleDefinition } from "@/lib/rules";

/** Shown while any ENABLED rule still has unverified thresholds or clause references (the `verified` flag in rules.config.json). */
export function PlaceholderBanner({ rules }: { rules: readonly RuleDefinition[] }) {
  const unverified = rules.filter((rule) => rule.enabled && !rule.verified);
  if (unverified.length === 0) return null;
  return (
    <Alert role="note">
      <TriangleAlert className="size-4" aria-hidden="true" />
      <AlertTitle>Placeholder values: not legal advice</AlertTitle>
      <AlertDescription>
        {unverified.length === rules.filter((r) => r.enabled).length ? "All rules use" : `${unverified.length} rule(s) use`} thresholds and code references not yet checked against UDCPR 2020 /
        NBC 2016. The results show how the check works; do not rely on them for an approval. Such rules are marked &ldquo;Placeholder&rdquo; under 3. Rules.
      </AlertDescription>
    </Alert>
  );
}
