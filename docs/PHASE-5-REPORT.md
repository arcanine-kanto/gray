# Phase 5 report: violation highlighting, selection and the results table

## What exists

| Piece | Where | Role |
|---|---|---|
| Report by element | `src/lib/rules/findings.ts` | `indexReport()`: regroups the report from "per rule" to "per element": fail / pass / estimated / skipped / not applicable. Pure, unit-tested. |
| Viewer | `src/components/viewer/viewer-scene.ts` | status colours, outlines, picking, selection, camera focus |
| Results panel | `src/components/panels/` | summary, placeholder banner, violations table, details card, skipped / not-applicable lists |
| Demo model | `src/lib/demo-model.ts`, `src/lib/domain/fixtures/meshes.ts` | the non-compliant mock house, drawn as boxes from its bounding boxes, in the same shape the IFC loader returns |
| Wiring | `src/components/app-shell.tsx` | runs the rules after every load, derives the viewer statuses, holds the selection |

## Behaviour

- **Colours:** violation = red, checked and passing = green, everything no rule evaluated = faint translucent grey. Room volumes are shown only when a rule evaluated them (otherwise they would fill the building).
- **Not colour alone:** violations also get a dark outline, the legend pairs each swatch with words, and the table shows severity as an icon plus a word and the source as a text badge (IFC / Estimated).
- **Selecting:** click an element in the 3D view, or a row in the table (the camera then flies to it). Both show the same details card: what was measured, what is required, the explanation, the clause (still `TODO: verify`), and whether the number came from the IFC or from geometry. A selected element gets a blue outline that stays visible through walls.
- **Skipped and not applicable** are listed with reasons, collapsed by default, and can be selected too ("Store door: no OverallWidth and no geometry").
- **Placeholder banner** appears while any enabled rule has `verified: false` (data-driven).
- **Demo button** loads the planted-defect house: always 4 violations, 2 skipped, 2 not applicable.

## Design decisions

| Decision | Why |
|---|---|
| The report is regrouped by element (`indexReport`) instead of the viewer reading rule results directly. | The viewer and the details card ask "what do the rules say about this element?"; the engine answers "what did this rule find?". One tested function bridges them. |
| **Click priority:** a checked solid element (door, window...) beats a checked room volume, which beats grey context. | A red door lives inside its room's translucent volume; without priority the room (nearer to the camera) swallows every click on the door. Found by the browser test below. |
| Only checked elements and violations are strongly coloured; the rest is context. | A reader should see the findings first, not a rainbow model. |
| Outlines on violations. | Red vs green alone fails for red-green colour blindness; a shape cue does not. |
| A new model resets statuses and selection inside the scene; the React effects run in a fixed order (scene, model, statuses, selection, focus). | Prevents a stale selection or colours from the previous file. |
| Rules run in the event handler right after loading, not during rendering. | Keeps rendering pure (the report carries a timestamp). |

## How it was verified

164 unit tests (81 + 14 new this phase: `indexReport`, fixture meshes, demo model, element index) plus a headless-Chromium run of the **production build** (25 checks,
scripts kept outside the repo as Playwright is not a project dependency). It reads the real WebGL canvas: a small PNG decoder finds red and green pixels in a screenshot,
the test clicks a red pixel with the real mouse, and checks the result.

| Check | Result |
|---|---|
| red and green pixels are drawn; legend and banner visible | pass |
| clicking a solid red pixel selects a violating door; its table row highlights; details show measured / required / clause | pass |
| the selected element has a blue outline in the canvas | pass |
| clicking a translucent red room volume selects that room; clicking empty space clears | pass |
| clicking a row selects the room (7.00 m² vs 9.00 m², source IFC) and the camera moves | pass |
| a geometry-based violation is labelled "Estimated" | pass |
| skipped list shows the store door with its reason; it can be selected | pass |
| keyboard: Enter on a row selects it | pass |
| real Duplex: red and green drawn; clicking a red element selects a 762 mm door | pass |
| loading a new model clears the old selection; 30 model switches leave one canvas | pass |
| mobile width: no horizontal overflow; no console errors or warnings | pass |

## Bugs found by this testing

1. **Room volumes stole clicks from the doors inside them** (real bug, fixed by the click priority above).
2. The first test run clicked the legend swatch because it sat inside the screenshot (test bug, fixed in the test).
3. The placeholder banner took too much vertical space (shortened).

## Known limitations

- A pass that rests on a geometry estimate is green in the 3D view like any other pass; the "Estimated" mark is in the table and details only. A visual cue (e.g. a hatched or lighter green) is a possible later refinement.
- Picking tests every visible mesh with a ray on each click. That is fine for the sample files (up to ~184k triangles in the earlier measurements) but was not profiled on very large models.
- Rules cannot yet be switched off or edited: that is Phase 6, so the same default rules always run.
- Selection is cleared when a new model loads; it is not remembered per file.
