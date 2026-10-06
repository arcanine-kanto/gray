# The rules

Five rules ship with v1. Each is **data** (`src/lib/rules/rules.config.json`: id, clause reference, severity, on/off, thresholds) plus a small **pure function**
(`src/lib/rules/evaluators/`) that reads only the normalized building model (millimetres, `null` for missing data).

> **Every threshold and clause reference below is a PLACEHOLDER.** None was taken from UDCPR 2020 or NBC 2016, and all five rules carry `"verified": false`.
> The numbers are round values chosen so the software can be built and tested. The checklist for replacing them with the real ones is
> [`TODO-VERIFY.md`](TODO-VERIFY.md). Greater Mumbai (DCPR 2034) is out of scope.

## How every rule reports

For each element a rule looks at, exactly one of these happens:

| Outcome | Meaning | Shown as |
|---|---|---|
| **Pass** | Evaluated and within the limit | green in 3D |
| **Violation** | Evaluated and outside the limit | red in 3D, a row in the table with measured vs required |
| **Not applicable** | The rule does not concern this element (e.g. a bathroom for a habitable-room rule) | grey |
| **Could not check** | Data the rule needs is missing. Never silently treated as a pass or a fail | listed with the reason, and exported as a `could_not_check` row |

Each measured value carries its **source**: `IFC` (declared in the file) or `Estimated` (measured from the 3D geometry, a fallback that every rule lets you switch off).
A message always says which one it used, so a reader can judge how far to trust it.

Room-based rules classify a room by its **name** (Name + LongName + ObjectType) because IFC does not say which rooms are habitable. Two keyword lists, both editable in the UI,
decide it: a name containing an *exclude* word is never judged (exclusion wins); otherwise a name containing a *habitable* word is judged; otherwise the room is not applicable;
a room with no name at all cannot be classified and is "could not check".

---

## 1. Door clear width (`door-clear-width`)

*Egress. UDCPR 2020 (placeholder clause).* Every door must be at least the minimum width.

| Parameter | Placeholder | Notes |
|---|---|---|
| `minWidthMm` | 800 | The limit. A door exactly at the limit passes. |
| `clearWidthDeductionMm` | 0 | IFC `OverallWidth` is the overall width, not the clear opening. Subtract a frame allowance here if the regulation means clear width. |
| `allowGeometryFallback` | on | Use the width measured from the mesh when the IFC declares none. |

**Width source, in order:** declared `OverallWidth` → width measured from the door's mesh → *could not check*. A declared width of zero or less is treated as absent (an exporter error).
**Honest limit:** a mesh-measured width includes the frame and trim and overstates the opening (measured on the Duplex sample: +152 mm). It is labelled *Estimated* and should not be taken as proof of compliance.

## 2. Habitable room minimum area (`habitable-room-min-area`)

*Room size. UDCPR 2020 (placeholder clause).* Every habitable room must have at least the minimum floor area.

| Parameter | Placeholder | Notes |
|---|---|---|
| `minAreaMm2` | 9 m² (shown in m² in the UI) | The limit. |
| `habitableKeywords` / `excludeKeywords` | bedroom, living, dining, study ... / toilet, bath, kitchen, corridor, roof ... | Editable word lists (see above). |
| `allowGeometryFallback` | on | Measure the area from the room volume when no `NetFloorArea` is declared. |

**Area source, in order:** declared `NetFloorArea` → floor area measured from the room's volume (projected area of its bottom faces, so an L-shaped room is measured correctly) → *could not check*.
In the real test files only the sports hall (a test-only file) declares `NetFloorArea`; the demo Duplex relies entirely on the geometry fallback.

## 3. Minimum ceiling height (`min-ceiling-height`)

*Height. UDCPR 2020 (placeholder clause).* Every room (except excluded names such as roof, shaft, lift) must have at least the minimum height.

| Parameter | Placeholder | Notes |
|---|---|---|
| `minHeightMm` | 2400 | The limit. |
| `excludeKeywords` | roof, shaft, lift, void, stair | Rooms never checked. |
| `allowGeometryFallback` | on | Use the height of the room volume. |
| `allowStoreyFallback` | on | Last resort: storey-to-storey elevation difference. |

**Height source, in order (first that exists wins):** `FinishCeilingHeight` (closest to a clear height) → `Height` (gross, can overstate) → height of the room volume → storey-to-storey height (gross, includes the slab).
The message names the source; a pass from a weaker source is weaker evidence. No source at all → *could not check*.

## 4. Stair riser height and tread depth (`stair-riser-tread`)

*Stairs. UDCPR 2020 (placeholder clause).* Each stair flight: risers no higher than the maximum, treads no shallower than the minimum. Checked separately per flight.

| Parameter | Placeholder | Notes |
|---|---|---|
| `maxRiserHeightMm` | 190 | Upper limit. |
| `minTreadDepthMm` | 250 | Lower limit. |
| `maxDeclaredToGeometryRatio` | 1.5 | A declared riser height that differs from the geometry by more than this factor is not trusted. |
| `allowGeometryFallback` | on | Estimate the riser as total rise ÷ number of risers. |

**Riser:** declared `RiserHeight` if it agrees with the geometry, otherwise the geometry estimate, with a note saying why.
**Why the cross-check exists:** the Duplex sample declares 636 mm for a riser that measures about 191 mm. The ratio is about 3.28 (feet per metre): an exporter wrote feet-converted numbers into a metre file.
Trusting the attribute would flag every riser as 3× too high. When the ratio looks like that unit error, the declared **tread** is distrusted as well.
**Tread:** declared `TreadLength` only. A tread cannot be measured reliably from a flight's bounding box, so a missing or distrusted tread is noted as "not checked" and the riser is still checked.
A flight with nothing checkable is *could not check*.

## 5. Window-to-floor area ratio (`window-floor-area-ratio`)

*Light and ventilation. UDCPR 2020 (placeholder clause).* In every habitable room, window area must be at least the minimum share of the floor area.

| Parameter | Placeholder | Notes |
|---|---|---|
| `minRatio` | 10 % (shown as a percentage in the UI) | The limit. |
| `proximityMm` | 300 | How close a window must be to a room, when the IFC does not link them. |
| `habitableKeywords` / `excludeKeywords` | as rule 2 | Same classification as rule 2. |
| `allowGeometryFallback` | on | Measure areas and find windows from the geometry. |

**Floor area:** as rule 2. **Windows of a room:** those linked by IFC space boundaries if the file has any; otherwise windows found **by position** (same storey, overlapping the room's height, within `proximityMm` of its outline).
**Honest limit:** position matching never missed an IFC-linked window on the Duplex, but it can include a neighbouring room's window, so it is an **upper bound** on the glazing and can only make a room look better than it is. The message and a note say so.
**Window area:** declared `OverallWidth × OverallHeight`, else measured from the window's mesh. A room with no window at all has ratio 0 and fails, with the evidence stated.

---

## Adding or changing a rule

*Changing a value:* edit it in the UI (live) or in `rules.config.json` (the shipped default). Values are validated; a bad value names the allowed range and the last valid value stays in use.
*Verifying a rule:* follow [`TODO-VERIFY.md`](TODO-VERIFY.md), then set `"verified": true` and update the test in `config.test.ts` that asserts "every rule is unverified".
*A new rule of an existing kind* (e.g. a kitchen minimum area): add an entry to `rules.config.json` that reuses an `evaluatorId` with different keywords and thresholds. No code change.
*A new kind of rule:* add a pure evaluator in `src/lib/rules/evaluators/`, register it in `registry.ts`, add its entry and `paramMeta` (the UI form is generated from it), and write a passing and a failing test.
