# TODO: verify against the official regulation

**Nothing in `rules.config.json` has been checked against UDCPR 2020 (Maharashtra) or NBC 2016.** Every number below is a
round PLACEHOLDER chosen so the software can be built and tested; none was taken from the regulation. Every clause reference is the
text `TODO: verify against ...`. Every rule has `"verified": false`.

For each row: find the clause in the official text, then fill in the clause number and the real value. Greater Mumbai (DCPR 2034) is out of scope.

## How to close an item

1. Open `src/lib/rules/rules.config.json`.
2. Replace `clauseRef` with the real clause reference, set the parameter to the real value, and set `"verified": true` once **all** items of that rule are checked.
3. `src/lib/rules/config.test.ts` currently asserts "every rule is unverified and every clause is a TODO". Update that test when you verify a rule (it is there to stop a placeholder being mistaken for law).

## Rule 1: Door clear width (`door-clear-width`)

| # | Item | Placeholder now | What to look up | Done |
|---|---|---|---|---|
| 1.1 | `clauseRef` | `TODO: verify against UDCPR 2020 (Maharashtra)` | Clause number that sets a minimum door width. Check whether it is in UDCPR or whether exits/doors are governed by NBC 2016 (Part 4, Fire and Life Safety) instead; if NBC, also change `standard` to `NBC 2016`. | [ ] |
| 1.2 | `minWidthMm` | `800` | The required minimum, and whether the regulation says *clear width* (opening) or *width of door* (leaf or frame). | [ ] |
| 1.3 | Does one value fit all doors? | one value for every door | Whether the minimum differs by door type or room (main entrance, internal, bathroom, exit door), by building use, or by occupancy. If so, the rule needs one definition per category (the evaluator can be reused). | [ ] |
| 1.4 | `clearWidthDeductionMm` | `0` | IFC `OverallWidth` is the overall width, not the clear opening. Decide whether to subtract an allowance for frame and leaf, and how much. | [ ] |
| 1.5 | `severity` | `error` | Whether a shortfall is a hard violation or a warning. | [ ] |

## Rule 2: Habitable room minimum area (`habitable-room-min-area`)

| # | Item | Placeholder now | What to look up | Done |
|---|---|---|---|---|
| 2.1 | `clauseRef` | `TODO: verify against UDCPR 2020 (Maharashtra)` | Clause number that sets the minimum area of a habitable room. | [ ] |
| 2.2 | `minAreaMm2` | `9000000` (9.0 m2) | The required minimum area, and its basis (net floor area, carpet area, including or excluding wall thickness). | [ ] |
| 2.3 | One value for all rooms? | one value for every habitable room | Whether the minimum differs by room type (bedroom, living room, kitchen), by number of rooms in the dwelling, or by tenement/plot category. Also whether there is a minimum *width* as well as an area. | [ ] |
| 2.4 | `habitableKeywords` | `bedroom, bed room, living, dining, drawing, study, family room, master` | The regulation's definition of "habitable room": which rooms it names. Adjust the list (and add local-language names used in your models). | [ ] |
| 2.5 | `excludeKeywords` | `toilet, bath, wc, washroom, kitchen, store, storage, utility, passage, corridor, hallway, lobby, foyer, stair, roof, garage, balcony, terrace, shaft, lift, closet, pantry, laundry` | Confirm none of these is actually habitable under the regulation. **Kitchen is excluded for now** only because its area is usually governed separately: check this. | [ ] |
| 2.6 | Area measured from geometry | floor area of the room volume | When the IFC has no `NetFloorArea`, the area is measured from the 3D room volume. Decide whether that is an acceptable basis for the regulation's area definition. | [ ] |
| 2.7 | `severity` | `error` | Hard violation or warning. | [ ] |

## Rules not built yet (they will arrive with placeholders in Phase 6)

Each will be added to this file when its rule is implemented: minimum ceiling / storey clear height, stair riser height and tread depth,
window-to-floor area ratio. Stretch rules (corridor width, exit travel distance) only if approved.
