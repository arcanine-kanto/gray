# Phase 3 report: the normalized building model

What was built: `loadIfc()` now also returns a `BuildingModel` (plain objects, millimetres) and an `ExtractionReport`
(what the file did and did not contain). The rule engine of Phase 4 will work on this model only.

How it was verified: 67 Vitest tests (unit tests with mock IFC objects, integration tests on a hand-made building written
in both millimetres and feet, and invariants on the real samples), plus the production build in headless Chromium, comparing the counts
the UI displays with known truth for all five bundled samples.

## What gets extracted

| Kind | Declared values read from IFC | Measured from the mesh (fallback source) |
|---|---|---|
| Storey | `Elevation` | n/a |
| Space | `Name`/`LongName`/`ObjectType` (room label), quantities `NetFloorArea`, `Height`, `FinishCeilingHeight`, windows via `IfcRelSpaceBoundary` | plan width/depth, height, **floor area** (bottom faces) |
| Door | `OverallWidth`, `OverallHeight`, `Pset_DoorCommon.IsExternal` | plan width/depth, height |
| Window | `OverallWidth`, `OverallHeight` | plan width/depth, height |
| Stair flight | `NumberOfRiser(s)`, `RiserHeight`, `TreadLength` (attribute, else `Pset_StairFlightCommon`) | total height |
| Wall | `Pset_WallCommon.IsExternal` | plan width/depth, height |

Every element also gets: id, GlobalId, name, storey, bounding box. A value the file lacks is `null`: never guessed, never defaulted.
Only standard-named sets are read. Vendor sets are deliberately ignored (see finding 2).

## Design decisions made in this phase

| Decision | Why |
|---|---|
| **No unit declared -> metres.** (The plan said millimetres.) | Measured: web-ifc treats unit-less raw numbers as metres, and so does the IFC default. Properties must follow the same rule as geometry, otherwise the two disagree by 1000x. A note is added to the report. |
| **Property units are converted in one place** (`units.ts`, `properties.ts`), including a property's own `Unit` and conversion-based units (feet, square feet). | Rules never see model units. Proven by a test where the same building written in feet yields the same millimetre values. |
| **Declared values and geometry values are stored side by side** (`declaredWidthMm` and `geometryDims`), never merged. | The rule decides "declared first, geometry as fallback" and says which one it used, so the policy is visible and testable. |
| **Plan-oriented rectangle for width/thickness**, not the axis-aligned box. | A door rotated 30 degrees would otherwise measure too wide. Unit-tested. |
| **Floor area = projected area of the bottom faces**, not the enclosing rectangle. | An L-shaped room is 12 m^2 but its enclosing rectangle is 16 m^2. Unit-tested. |
| **`IfcRelDefinesByProperties` is read once into an index**, type-level sets apply and the element's own sets override them. | Faster and clearer than asking web-ifc to resolve each element recursively. |
| **Spaces are streamed separately** (`spaceMeshes`) and kept out of the drawable list. | web-ifc skips them by default; drawn, they would fill every room and hide the building. |
| **Numbers are tidied** to 12 significant digits. | `2.01 m * 1000` was `2009.9999999999989` mm. |
| **Extraction reads IFC only through a small `IfcReader` interface.** | The same code runs on real files and on mock objects, so unit and property logic is tested without WebAssembly. |

## Missing data per sample

Each cell is "present / total". A dash means the file has no such element. "Declared" columns come from the IFC file; "geometry" means a mesh was found.

| Sample | Storeys: Elevation | Doors: width / height / IsExternal | Windows: width / height | Spaces: label / **NetFloorArea** / Height / FinishCeilingHeight / boundaries | Flights: risers / RiserHeight / TreadLength | Walls: IsExternal |
|---|---|---|---|---|---|---|
| **duplex-apartment** (IFC2x3) | 4/4 | 14/14 · 14/14 · 14/14 | 24/24 · 24/24 | 21/21 · **0/21** · **0/21** · **0/21** · 21/21 | 2/2 · 2/2 · 2/2 | 57/57 |
| **sports-hall** (IFC4) | 3/3 | 21/21 · 21/21 · 21/21 | 69/69 · 69/69 | 48/48 · 48/48 · 48/48 · **0/48** · **0/48** | - | 78/78 |
| simple-building (IFC4) | 1/1 | - | - | 2/2 · **0/2** · **0/2** · **0/2** · **0/2** | - | **0/4** |
| simple-building (IFC4.3) | **0/1** | - | - | 2/2 · **0/2** · **0/2** · **0/2** · **0/2** | - | **0/4** |
| wall-with-window (IFC4) | 1/1 | - | 1/1 · 1/1 | - | - | 1/1 |
| *duplex-rooms-and-spaces* (not bundled) | 3/3 | - | - | 37/37 · **0/37** · **0/37** · **0/37** · **2/37** | - | - |
| *schependomlaan-stairs* (not bundled) | 1/1 | - | - | - | - (no IfcStair at all) | - |

Geometry and storey assignment were present for **every** element of every file (100%).

## Findings that change how the rules must be written

1. **Room area is usually not declared.** `NetFloorArea` exists in only 1 of 5 bundled files (the sports hall). The Duplex, the main demo
   model, has none, so for it the area rule runs entirely on the geometry fallback. This is why that fallback had to be accurate (finding 4).
2. **The Duplex has the area, but only in Revit's own property set** (`PSet_Revit_Dimensions.Area`, and `GSA Space Areas`). By design we do not
   read vendor sets as if they were standard: the meaning of a vendor "Area" is not guaranteed. An optional, clearly-labelled vendor alias is
   possible later if you want it.
3. **The Duplex declares a wrong `RiserHeight`.** Both flights say 636 mm; the geometry gives about 191 mm (3050 mm over 16 risers). The ratio
   is about 3.28, the number of feet in a metre: the exporter wrote feet-converted numbers into a metre-declared file. A rule that trusted the attribute would
   flag every riser as 3x too high. Extraction now detects this (declared vs geometry differ by more than 1.5x) and adds a data-quality note;
   the Phase 6 stair rule should **cross-check declared against geometry** and report the disagreement instead of a false violation.
4. **Geometry measurements are validated on real data.** In the sports hall, for all 48 rooms the declared `NetFloorArea` and the area
   measured from the mesh agree to 1.2 x 10^-6 (relative); declared and measured heights are identical; for all 21 doors and 69 windows the
   measured width equals the declared width. Two independent routes (property units and mesh geometry) land on the same number.
5. **Geometry overstates door width in the Duplex**: 1402 mm measured against 1250 mm declared, 914 against 762 (+152 mm both times). The mesh includes frame and trim.
   So a geometry-derived door width is an *upper bound*. The rule must label it approximate in the message, and it should not be trusted to prove compliance.
6. **Windows are linked to rooms in only 8 of the Duplex's 21 rooms**, although all 21 have space boundaries (those mostly relate rooms to walls and floors, not
   to windows). The sports hall, which has 69 windows, has no space boundaries at all, and the other files have no windows. The window-to-floor-ratio rule therefore
   needs the planned geometric fallback (same storey, window near the room's bounds), clearly labelled in the message.
7. **A space is not always a room.** The Duplex contains "R301 Roof", a 135 m^2 volume. The habitable-room rule must classify by name and skip
   the rest, reporting them as skipped.
8. **IFC4.3 sample has no storey elevation** (0/1), while the same model in IFC4 has it. Rules needing elevation must tolerate null.
9. **Doors, windows and stairs are rare in the samples** (doors: Duplex and sports hall only; stair flights: Duplex only), as already seen in Phase 2.
   The non-compliant fixture of Phase 5 remains necessary for a guaranteed failing demo.

## Performance

Extraction time (Node, per file): Duplex 110 ms, sports hall 240-300 ms, 37-room MEP file 70 ms, small files under 10 ms. Browser (production build):
longest main-thread block during a whole load was 212 ms (Duplex), 337 ms (sports hall), so still no Web Worker needed. The cost is dominated by reading every
property-relation once; it grows with the number of relations, which has not been tested above ~9 MB files.

## Known limitations (not fixed, on purpose)

- A door's width comes from `OverallWidth` only. `Qto_DoorBaseQuantities.Width` is not read as an alternative; a file with only that would use geometry.
- `IfcStair` that has no `IfcStairFlight` is not turned into a flight; the report says so instead (none of the samples has that case).
- A prefix on `SQUARE_METRE` is read as "prefix applied to the metre, squared"; the standard is ambiguous and no sample uses it.
- Property sets are read for the six entity kinds above, not for every element in the file.
- `boundaryWindowIds` is null for a room with no boundary relation at all, and `[]` for a room that has boundaries but no window among them.
