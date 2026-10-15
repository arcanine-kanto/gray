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

## Rule 3: Minimum ceiling height (`min-ceiling-height`)

| # | Item | Placeholder now | What to look up | Done |
|---|---|---|---|---|
| 3.1 | `clauseRef` | `TODO: verify against UDCPR 2020 (Maharashtra)` | Clause number that sets a minimum room / ceiling height. | [ ] |
| 3.2 | `minHeightMm` | `2400` | The required minimum, and what it is measured between (floor finish to ceiling finish, floor to slab soffit...). | [ ] |
| 3.3 | Which rooms | every room except those whose name contains an exclude keyword | Whether the minimum differs by room (habitable room, kitchen, bathroom, corridor, store), by floor, or by ventilation (air-conditioned or not), and whether it applies to mezzanines or basements. | [ ] |
| 3.4 | `excludeKeywords` | `roof, shaft, lift, void, stair` | Which spaces the regulation does not cover. | [ ] |
| 3.5 | Height basis used when the IFC has no clear height | room Height quantity (gross), else the 3D room volume, else storey-to-storey (gross, includes the slab) | Whether a gross height is an acceptable stand-in for the regulation's height. All three overstate a clear height, so a pass on them is weaker evidence. | [ ] |
| 3.6 | `severity` | `error` | Hard violation or warning. | [ ] |

## Rule 4: Stair riser height and tread depth (`stair-riser-tread`)

| # | Item | Placeholder now | What to look up | Done |
|---|---|---|---|---|
| 4.1 | `clauseRef` | `TODO: verify against UDCPR 2020 (Maharashtra)` | Clause number(s) for stair riser and tread. Check whether exit stairs of a building are governed by NBC 2016 (Part 4, Fire and Life Safety) instead, and set `standard` accordingly. | [ ] |
| 4.2 | `maxRiserHeightMm` | `190` | The maximum riser height. | [ ] |
| 4.3 | `minTreadDepthMm` | `250` | The minimum tread depth, and whether it is measured to or excluding the nosing. | [ ] |
| 4.4 | One value for all stairs? | one value for every flight | Whether the limits differ by building use or type (residential, public, assembly), by stair kind (main, service, fire escape, spiral), or by width. | [ ] |
| 4.5 | `maxDeclaredToGeometryRatio` | `1.5` | NOT a regulatory value: a data-quality tolerance. A declared riser that differs from the 3D model by more than this factor is not trusted (it caught a real exporter error). Decide whether 1.5 is the right sensitivity. | [ ] |
| 4.6 | Accuracy of estimated risers | riser = total rise / number of risers, from the flight's bounding box | A riser estimated this way is only good to a few percent (the Duplex gives 191 mm against a 190 mm placeholder limit). Decide whether a tolerance band should apply before an *estimated* riser is called a violation. | [ ] |
| 4.7 | `severity` | `error` | Hard violation or warning. | [ ] |

## Rule 5: Window-to-floor area ratio (`window-floor-area-ratio`)

| # | Item | Placeholder now | What to look up | Done |
|---|---|---|---|---|
| 5.1 | `clauseRef` | `TODO: verify against UDCPR 2020 (Maharashtra)` | Clause number that sets the minimum window / opening area for a habitable room. | [ ] |
| 5.2 | `minRatio` | `0.1` (10 %) | The required share, and the basis: total window area, glazed area, or openable (ventilation) area, against net floor area. The software measures overall window width x height. | [ ] |
| 5.3 | One value for all rooms? | one value for every habitable room | Whether it differs by room type, by window position (external wall, shaft, adjoining room), or by climate zone. | [ ] |
| 5.4 | `habitableKeywords` / `excludeKeywords` | same lists as rule 2 | Same questions as 2.4 and 2.5. | [ ] |
| 5.5 | `proximityMm` | `300` | NOT a regulatory value: how close a window must be to a room to count when the IFC does not link them. Windows found this way are an upper bound (a neighbour's window may be included). Decide whether a result that rests on it should be a violation or only a warning. | [ ] |
| 5.6 | `severity` | `error` | Hard violation or warning. | [ ] |

## Rule 6: Building height (`building-height-max`)

| # | Item | Placeholder now | What to look up | Done |
|---|---|---|---|---|
| 6.1 | `clauseRef` | `TODO: verify against UDCPR 2020 (Maharashtra)` | Clause(s) that limit building height for PMC / PCMC: by road width, by plot, by zone (e.g. hill-top / hill-slope, congested area). | [ ] |
| 6.2 | `maxHeightMm` | `15000` | The limit for the case being checked. It is probably not one number: if it depends on road width, the rule needs that input (Project details) and a table of bands. | [ ] |
| 6.3 | How height is measured | from the bottom of the ground-storey walls to the highest point of the model | The regulation's definition: from which level (average ground level, road level, plinth?) to which (terrace slab top? parapet?), and what is excluded (parapet, stair cabin, lift machine room, water tank). The model estimate includes all of them. | [ ] |
| 6.4 | Height limits from outside UDCPR | typed into Project details as one optional limit | Airport (AAI NOCAS, Lohegaon), defence and fire-service limits: confirm they are separate NOCs, and whether any applies automatically by location. | [ ] |
| 6.5 | `severity` | `error` | Hard violation or warning. | [ ] |

## Rule 7: FSI (`fsi-max`)

| # | Item | Placeholder now | What to look up | Done |
|---|---|---|---|---|
| 7.1 | `clauseRef` | `TODO: verify against UDCPR 2020 (Maharashtra)` | Clause(s) defining FSI, built-up area and permissible FSI (basic, premium, TDR, ancillary). | [ ] |
| 7.2 | Permissible FSI | typed into Project details | Nothing to look up for the software: the architect enters it. Later, a road-width table could compute the basic FSI (docs/PHASE-9-PLAN.md, D1). | [ ] |
| 7.3 | Built-up area basis | gross area covered by floor slabs, per storey | Which areas the regulation excludes from FSI (staircases, lift wells, balconies up to a limit, services, parking floors, refuge areas). None are excluded now, so the achieved FSI can be overstated. | [ ] |
| 7.4 | `includeBasements` | `false` | Whether basements count towards FSI, and under what use (parking, services, habitable). | [ ] |
| 7.5 | `severity` | `error` | Hard violation or warning. | [ ] |

## Rule 8: Ground coverage (`ground-coverage-max`)

| # | Item | Placeholder now | What to look up | Done |
|---|---|---|---|---|
| 8.1 | Does the limit exist? | the rule exists | **Whether UDCPR sets a percentage ground-coverage limit for PMC / PCMC plots of this type at all**, or controls coverage through marginal distances only. If no percentage applies, delete the rule (do not keep an invented value). | [ ] |
| 8.2 | `clauseRef` | `TODO: verify against UDCPR 2020 (Maharashtra)` | The clause, if 8.1 says the limit exists. | [ ] |
| 8.3 | `maxCoverageRatio` | `0.5` (50%) | The limit, and whether it differs by zone, plot size or building use. | [ ] |
| 8.4 | Footprint basis | floor area of the ground storey | Whether upper-floor projections, porches, stilts or basements beyond the building line count towards coverage. | [ ] |
| 8.5 | `severity` | `error` | Hard violation or warning. | [ ] |

## Stretch rules

Corridor minimum width and exit travel distance are built only if approved, and would be added to this file at that point.
