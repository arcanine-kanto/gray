import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";

/**
 * Placeholder showing the planned rule list. The real list is generated from rules.config.json
 * (Phase 4) and thresholds become editable in Phase 6. Names only: no thresholds or clause numbers yet.
 */
const PLANNED_RULES = [
  "Door clear width",
  "Habitable room minimum area",
  "Minimum ceiling / storey height",
  "Stair riser height and tread depth",
  "Window-to-floor area ratio",
];

export function RulesPanel() {
  return (
    <ul className="space-y-3">
      {PLANNED_RULES.map((name, i) => {
        const id = `planned-rule-${i}`;
        return (
          <li key={name} className="flex items-center justify-between gap-3">
            <Label htmlFor={id} className="text-sm font-normal">
              {name}
            </Label>
            <Switch id={id} disabled defaultChecked />
          </li>
        );
      })}
    </ul>
  );
}
