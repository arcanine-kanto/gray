# Phase 2 report: loading IFC in the browser and rendering it

How it was verified: Vitest integration tests run the real web-ifc WASM (Node build) on the files below, and a
headless Chromium (Playwright, software WebGL) drove the **production build** (`pnpm build && pnpm start`) through the real UI.
Playwright is not a project dependency; the scripts lived outside the repo.

## Facts about web-ifc 0.0.78 that the design now relies on

Each was measured, not assumed. The tests that pin them are named in brackets.

| Finding | Evidence | Consequence |
|---|---|---|
| **Geometry is always in metres**, whatever unit the file declares. | Files declared in m (Duplex) and mm (Simple building) both give plausible building sizes; a hand-made box declared in FEET came out as 2000 ft × 0.3048 = 609.6 m. [`load-ifc.test.ts`: "converts a file declared in FEET"] | One rule: ×1000 gives mm. No need to parse the unit for geometry. (Units are still needed for *property* values, Phase 3.) |
| **Axes are Y-up**: web-ifc outputs `(x, z, -y)` of the IFC coordinates. | Hand-made box at IFC y 5000..6000, z 7000..10000 came out as y 7..10, z -6..-5. [`geometry.test.ts`, `load-ifc.test.ts`] | The parser applies the inverse once, so everything downstream uses IFC's own axes (Z up). The viewer then rotates to three.js's Y-up with one transform. |
| **`IfcSpace` and `IfcOpeningElement` are not in the default mesh stream.** | Duplex: 21 spaces in the file, 0 drawn. `StreamAllMeshesWithTypes(..., [IFCSPACE])` returns all 21 (568 triangles). | Phase 3 streams spaces explicitly (needed for the room-area geometry fallback and for highlighting rooms). |
| `FlatMesh.delete()` is declared in the typings but **does not exist** on the object passed to the stream callback. | Calling it throws `mesh.delete is not a function`. | We do not call it. We do free each `IfcGeometry` (`geometry.delete()`), and `CloseModel` + `Dispose` at the end. |
| `COORDINATE_TO_ORIGIN` shifts the model (sizes unchanged), in all three axes including height. | Duplex min corner moved from (-0.2, -1.6, -4.4) to (-8.6, -1.4, -4.8) m. **Not demonstrated on a file with large coordinates**: no available sample puts geometry far from the origin (see note below). | Kept on by default as a safeguard: a 32-bit float can only resolve 16 mm at 150 km from the origin and 32 mm at 414 km (computed). Geometry coordinates must never be compared with elevations read from IFC properties. |
| web-ifc prints `[WEB-IFC][error] ...` for geometry it cannot build. | `TriangulateBounds() No basis found for brep!` for 8 ids in "example project location". | Non-fatal. Log level is set to errors only. |

## Results per file (production build, headless Chromium)

"Longest block" is the longest main-thread task (PerformanceObserver `longtask`, threshold 50 ms) during the whole load.

| File | Source / licence | Schema | Size | Drawn elements | Triangles | Parse / geometry | Longest block | Result |
|---|---|---|---|---|---|---|---|---|
| duplex-apartment-ifc2x3 | buildingSMART community, CC BY 4.0 (bundled) | IFC2X3 | 2.3 MB | 215 | 26,774 | 110 / 170 ms | 183 ms | Correct: upright two-storey house, windows, doors, stairs. |
| simple-building-architecture-ifc4 | buildingSMART, CC BY 4.0 (bundled) | IFC4 | 139 KB | 12 | 1,127 | 3 / 5 ms | 74 ms | Loads. **Looks odd**: the file has stray objects far from the house (a cube, a speck), so the fitted view shows a small house off to one side. Data, not a bug. |
| simple-building-architecture-ifc4x3 | buildingSMART, CC BY 4.0 (bundled) | IFC4X3_ADD2 | 139 KB | 12 | 1,127 | 2 / 5 ms | 73 ms | Same as above. **IFC4.3 loads fine.** |
| wall-with-opening-and-window-ifc4 | buildingSMART, CC BY 4.0 (bundled) | IFC4 | 12 KB | 2 | 44 | 1 / 1 ms | 0 ms | Correct: 3.0 × 0.3 × 2.0 m wall with an opening. The glass pane is very faint. |
| example-project-location-ifc4 | buildingSMART community repo (repo-level CC BY 4.0, no per-file statement); **bundled from Phase 3 as `sports-hall-ifc4.ifc`**. A Revit-exported sports hall in Amersfoort | IFC4 | 2.8 MB | 464 | 163,423 | 50 / 205 ms | 212 ms | Looks right (a two-wing building). 8 breps could not be triangulated (console errors); nothing obviously missing. |
| duplex-rooms-and-spaces (`Duplex_M_...`) | buildingSMART community, CC BY 4.0; not bundled (8.8 MB) | IFC2X3 | 8.4 MB | 487 | 183,914 | 123 / 174 ms | 130 ms | Loads. Mostly MEP (flow segments and fittings); 37 spaces exist but are not drawn (see above). |
| schependomlaan-stairs | TU Eindhoven, "scientific and academic purposes" only; not bundled | IFC2X3 | 327 KB | 150 | 16,836 | 35 / 27 ms | < 50 ms | Correct: three stair flights with landings. **Contains no `IfcStair`/`IfcStairFlight`**; the stairs are slabs and beams. |

**No file failed to load.** Two designed bad inputs (garbage after a valid STEP header; a real file cut off at 6 KB) both end in a
friendly error panel, not a crash.

### Which rule-relevant entities each file contains (counted in the STEP text)

| File | Storeys | Spaces | Doors | Windows | Stairs | Stair flights | Space boundaries |
|---|---|---|---|---|---|---|---|
| duplex-apartment-ifc2x3 | 4 | 21 | 14 | 24 | 2 | 2 | 265 |
| simple-building-architecture-ifc4 / ifc4x3 | 1 | 2 | 0 | 0 | 0 | 0 | 0 |
| wall-with-opening-and-window-ifc4 | 1 | 0 | 0 | 1 | 0 | 0 | 0 |
| example-project-location-ifc4 | 3 | 48 | 21 | 69 | 0 | 0 | 0 |
| duplex-rooms-and-spaces | 3 | 37 | 0 | 0 | 0 | 0 | 8 |
| schependomlaan-stairs | 1 | 0 | 0 | 0 | 0 | 0 | 0 |

**Takeaway for the demo:** the Duplex is the only bundled file that exercises all five v1 rules (doors, spaces, windows, stairs,
space boundaries). The planned non-compliant fixture (Phase 5) remains essential for a guaranteed failing case.

Note on large coordinates: the "example project location" file is georeferenced (its readme puts the world origin at Amersfoort map
coordinates 149692 / 413790 m), but that georeferencing is stored as IFC map-conversion data. The vertex coordinates stay near the project base point
(min corner about -9 m even with the shift off). So the origin shift is untested against a real file; it is a precaution backed only by the float32
arithmetic above.

## Performance and the Web Worker decision

- Worst main-thread block on any file: **212 ms** in the first run and **341 ms** in the final re-run of the same build (3 MB, 163k triangles; run-to-run noise on a shared cloud CPU). Largest file tested: 8.4 MB, 130-144 ms. The table above shows the first run.
- The "loading" panel is painted before each stage (the loader yields to the browser first), and the spinner and progress bar are visible.
- **Decision: no Web Worker for now**, as specified (only if medium files freeze). The loader is one async function with typed-array output, so it
  can move into a worker later. Files of 50-100 MB were not available to test; Phase 7's performance pass should revisit this with a synthetic large file.
- Caveat: timings come from a cloud container CPU with software WebGL; a laptop with a GPU should render faster, parse similarly.

## Production checks

- `/wasm/web-ifc.wasm` is served as **`200 application/wasm`** by `next start`. `scripts/copy-wasm.mjs` copies it from the installed
  package on `postinstall`/`predev`/`prebuild`; `public/wasm/` is git-ignored. (Still to confirm on Vercel itself in Phase 8.)
- 40 consecutive sample loads left exactly **1 canvas** in the DOM and no "too many WebGL contexts" warnings, so geometry, materials and the
  renderer are being disposed. web-ifc is closed and disposed after each load, success or failure.
- No console errors or warnings during normal loading. The only console errors are the deliberate `console.error` of the two bad-input tests.

## Bugs found by this testing and fixed in this phase

1. Left column overflowed horizontally when a file name was long (Radix `ScrollArea` wraps content in a `display: table` div). Fixed; measured: widest child 319 px inside a 320 px column.
2. File names such as `ifc2x3` displayed as `ifc2×3` (font contextual alternates). Disabled `calt` so names show exactly.
3. ESLint rule `react-hooks/set-state-in-effect` flagged the WebGL check; replaced by a state initialiser.
4. The ESLint boundary config had two overlapping `no-restricted-imports` blocks, so the later one silently replaced the earlier one for `src/lib/rules/` (this was already fixed at the end of Phase 1; verified again with probe files).

## Known limitations (not fixed, on purpose)

- **Camera fit uses all geometry**, including stray distant objects (see the simple-building files). Could be made robust to outliers; not worth the complexity yet.
- One colour per element (the placed geometry with the most triangles). Fine for now: Phase 5 recolours by compliance status anyway.
- Materials are `DoubleSide` because real IFC files often have inconsistent triangle winding.
- Sample `example-project-location` and `Schependomlaan` files are test-only, not bundled (licence). Their results above are reproducible by downloading them from the buildingSMART community repository.
