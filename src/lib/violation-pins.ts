/**
 * Numbers the elements that have violations, so the 3D view (a pin on the element) and the results table (the same number beside its rows)
 * can point at each other. Pure.
 *
 * The number follows the order of the violation list (the order of the table), by FIRST appearance. An element with two violations keeps one number.
 */
import type { Violation } from "@/lib/rules";

export interface ViolationPin {
  elementId: string;
  /** 1, 2, 3 ... in table order. */
  number: number;
  /** For hover text and screen readers: "1. Bedroom 2 door: Door clear width". */
  label: string;
}

export function violationPins(
  violations: readonly Pick<Violation, "elementId" | "elementName" | "ruleName">[],
  /** A plain-language name for an element (see element-index.ts); falls back to the name in the file. */
  describe: (elementId: string) => string | undefined = () => undefined,
): ViolationPin[] {
  const order: string[] = [];
  const byElement = new Map<string, { name: string; rules: string[] }>();
  for (const v of violations) {
    let entry = byElement.get(v.elementId);
    if (!entry) {
      entry = { name: describe(v.elementId) ?? v.elementName, rules: [] };
      byElement.set(v.elementId, entry);
      order.push(v.elementId);
    }
    if (!entry.rules.includes(v.ruleName)) entry.rules.push(v.ruleName);
  }
  return order.map((elementId, index) => {
    const { name, rules } = byElement.get(elementId)!;
    return { elementId, number: index + 1, label: `${index + 1}. ${name}: ${rules.join(", ")}` };
  });
}

/** element id -> pin number, for the table. */
export const pinNumbers = (pins: readonly ViolationPin[]): Map<string, number> => new Map(pins.map((pin) => [pin.elementId, pin.number]));
