import { describe, expect, it } from "vitest";
import { orderForTable, pinNumbers, violationPins } from "./violation-pins";

const v = (elementId: string, elementName: string, ruleName: string) => ({ elementId, elementName, ruleName });

describe("violationPins", () => {
  it("numbers elements by first appearance, in list order", () => {
    const pins = violationPins([v("b", "Door B", "Door width"), v("a", "Room A", "Room area"), v("c", "Stair", "Riser")]);
    expect(pins.map((p) => [p.elementId, p.number])).toEqual([["b", 1], ["a", 2], ["c", 3]]);
  });
  it("gives an element with two violations ONE number and names both rules", () => {
    const pins = violationPins([v("a", "Room A", "Room area"), v("b", "Door", "Door width"), v("a", "Room A", "Window ratio")]);
    expect(pins).toHaveLength(2);
    expect(pins[0]).toEqual({ elementId: "a", number: 1, label: "1. Room A: Room area, Window ratio" });
    expect(pins[1].number).toBe(2);
  });
  it("does not repeat a rule name for the same element", () => {
    expect(violationPins([v("a", "X", "R"), v("a", "X", "R")])[0].label).toBe("1. X: R");
  });
  it("is empty for no violations and maps ids to numbers", () => {
    expect(violationPins([])).toEqual([]);
    expect(pinNumbers(violationPins([v("a", "A", "R"), v("b", "B", "R")]))).toEqual(new Map([["a", 1], ["b", 2]]));
  });
  it("uses a plain description for the label when one is given", () => {
    const pins = violationPins([v("a", "M_Single-Flush:1:2:3", "Door clear width")], (id) => (id === "a" ? "Door 762 × 2032 mm, Level 1" : undefined));
    expect(pins[0].label).toBe("1. Door 762 × 2032 mm, Level 1: Door clear width");
  });
});

describe("orderForTable", () => {
  it("lists whole-building violations first and leaves them out of the pins, so pin 1 is always visible in 3D", () => {
    const list = [v("door", "Door", "Door width"), v("B", "Building", "FSI"), v("room", "Room", "Room area"), v("B", "Building", "Building height")];
    const { all, pinnable } = orderForTable(list, "B");
    expect(all.map((x) => `${x.elementId}:${x.ruleName}`)).toEqual(["B:FSI", "B:Building height", "door:Door width", "room:Room area"]);
    expect(violationPins(pinnable).map((p) => [p.elementId, p.number])).toEqual([["door", 1], ["room", 2]]);
  });
});
