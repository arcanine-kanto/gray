# Design decisions (viva notes)

One short entry per major decision: **what we chose, why, and what it costs.** Numbers cited were measured on this project's own test files (see the phase reports in `docs/`).
Reference numbers in brackets point to the research list in the README.

## Architecture

**1. Everything runs in the browser (web-ifc compiled to WebAssembly). No server processes an IFC file, and there is no database.**
Why: the model never leaves the user's machine (privacy), and it avoids Vercel's 4.5 MB request-body limit, which many IFC files exceed. Cost: the user's own device does the work, so large files are slow (see decision 12).
The only server code the brief permitted, natural-language-to-rule, was deliberately not built.

**2. Three layers with enforced boundaries: parser (`lib/ifc`) → normalized model (`lib/domain`) → rule engine (`lib/rules`) → viewer.**
Why: IFC is messy and rules should not be. Only the parser imports web-ifc; rules see plain objects in millimetres, so they are unit-tested with mock data and no WebAssembly [1]. `pnpm lint` fails if a boundary is crossed (verified with probe files).

**3. Units are converted once, in the parser, to millimetres (areas in mm²). A file with no declared unit is treated as metres.**
Why: rules never see model units. Measured: web-ifc geometry is always metres whatever the file says, and treats unit-less numbers as metres, so properties must follow the same rule or the two disagree by 1000×. Proven by a test where the same building written in feet gives identical millimetre values.

**4. Missing data is `null`, never guessed, and a "declared" value is stored beside the geometry-derived one.**
Why: real files are incomplete (e.g. `NetFloorArea` exists in 1 of 5 bundled files) [4]. The rule, not the parser, decides "declared first, geometry as fallback", and says which one it used.

## Rules

**5. Rules are data plus a small pure evaluator.** Thresholds, clause, severity and on/off live in `rules.config.json`; changing a threshold needs no code change, and one evaluator can serve several rules (different keywords, different limits) [1][5].
Config is validated as untrusted input because the UI edits it, and every problem is reported at once.

**6. Four outcomes per element, not two: pass/fail, could not check, not applicable, and "checked using an estimate".**
Why: a missing value must never be silently a pass or a fail, and "it is a bathroom" is not a data problem. The UI and the exports keep these apart. The report says "Nothing could be checked", which is not the same as "no violations".

**7. Every violation explains itself:** measured value, required value, unit, rule, clause reference, and whether the number came from the IFC file or an estimate from the 3D geometry [1]. An element is described by what it is, its size and where it is ("Door 762 × 2032 mm · Level 1 · near A101 Foyer, A103 Kitchen"), not by the exporter's name: four doors of one Revit type are called `M_Single-Flush:0762 x 2032mm:0762 x 2032mm:<id>` and differ only by that trailing id. The model's own name stays as fine print and in the exports. "Near" is honest wording: it comes from bounding boxes (rooms within 300 mm on the same storey), not from the real door-to-room relation.

**8. Distrust declared values that contradict the geometry.** The Duplex sample declares a 636 mm riser for a flight that measures about 191 mm (ratio ≈ 3.28, feet per metre: an exporter unit error). The stair rule cross-checks, uses the geometry, and adds a visible note. Trusting the attribute would have flagged every riser.

**9. Placeholders are loud, not hidden.** No UDCPR / NBC clause number or value was invented: every value is a round placeholder, every clause reads "TODO: verify against ...", every rule has `verified: false`, and `docs/TODO-VERIFY.md` lists each item.
The UI shows a banner, exports carry a `rule_verified` flag, an `-unverified` file name and a disclaimer. Cost: the results demonstrate the method, not legal compliance.

**10. "Habitable room" comes from editable keyword lists on the room name; exclusion wins; an unrecognised name is not judged.** IFC does not say which rooms are habitable and names are free text. Better to not judge than to judge wrongly.

## Viewer and performance

**11. A plain `ViewerScene` class (not a React-three wrapper), colour-coded by status, with on-demand rendering and a click priority: solid element > room volume > context.**
Why: small enough to explain line by line, and nothing renders when nothing changes. The priority fixes a real bug found in testing: a room's translucent volume was swallowing clicks meant for the door inside it.

**12. Loading runs in a Web Worker, justified by measurement, and the viewer draws in batches.**
Phase 2 decided "no worker" because nothing froze. Phase 7 measured a 16 MB file freezing the page for 9.6 s; the profile showed that a worker alone was not enough (three.js per-mesh costs dominated), so elements of the same status are merged into a few meshes, with a lookup from triangle to element so picking still works. Freeze fell to about 0.3 s (16 MB) and 0.65 s (43 MB).
Cancel terminates the worker, so it stops at once. Cost: parse has no sub-progress (one blocking WebAssembly call), and a 43 MB file still takes about 10 s.

**13. Room volumes are used for the area/height fallback, but never drawn solid.** web-ifc skips `IfcSpace` by default, so spaces are streamed explicitly and kept out of the drawable list (drawn solid they would hide the building).

**14. The 3D view shows the design first and the flaws on top of it.** Colouring every element green or red hides what the building actually is (the Duplex became a green block). So the default "Design" view keeps the model's own colours and paints only the flaws red; "Pass / fail" is one click away.
To make flaws easy to find: a numbered pin on each flawed element (a real button, so it works with a keyboard and screen readers) whose number matches the table row; pins hidden inside the building are drawn dashed.
To understand the design: soft shadows and a ground grid for depth, thin edge lines along the model's own surfaces (skipped above 120,000 triangles, where they would cost too much), and a **Cut height** slider that slices off everything above a level so rooms, stairs and doors are visible.
The cut is a clipping plane shared by every material, so shadows are cut too; a part that is cut away cannot be clicked. Clicking a hidden flaw in the table lowers the cut just above it. Cost, measured: load times unchanged within noise (16 MB file 4.0 s to 4.1 s, 43 MB file 10.0 s to 11.0 s), and page memory on the 16 MB file rose from 40 to 65 MB.

## Export

**15. Export code is pure and tested; only the download helper touches the browser.** CSV has one row per violation plus one per element that could not be checked, so a reader sees what was *not* verified.
Element names come from an untrusted file, so text cells that start with `= + - @` are prefixed with an apostrophe (formula injection); the output is RFC 4180 with a UTF-8 BOM. JSON stores the rules as they were when the check ran, because a violation list means nothing without its thresholds.

## Process

**16. Tests are written so they can fail.** Real web-ifc on sample files, mock readers, reference-implementation comparisons, and mutation checks (deliberately breaking code to see the tests fail). Mutation checks exposed real gaps: a missing height-overlap test in window matching, `NaN mm` in exported display columns, and an untested line-break quoting rule.
Browser behaviour was verified on the production build in headless Chromium, not only in dev mode.

**17. Dependencies kept minimal:** Next.js, React, three.js, web-ifc, shadcn/ui (Radix), Tailwind, Vitest. No state library, no CSV library, no 3D wrapper.
