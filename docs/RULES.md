# The rules

## UDCPR rules

The reference is the Government of Maharashtra Urban Development Department's **UDCPR 2020, updated 30 January 2025**.
Printed pages are used in the app. The PDF viewer page numbers are shown below. The copy is hosted by a third party,
and subsequent amendments and project-specific provisions must be checked with the planning authority.
[UDCPR compilation PDF](https://raw.githubusercontent.com/clumsypasta/API-UDCPR/71c5cba75fffacf7b48a5287c1cfce31b2a28400/rag%20context%20files/UDCPR%20Updated%2030.01.25%20with%20earlier%20provisions%20%26%20corrections.pdf)

| Check | Clause and limits | IFC or project input |
|---|---|---|
| Kitchen height | §9.3.2, printed p. 154 (PDF p. 176). At least 2.75 m to the lowest slab underside, with an exception for the portion occupied by the upper-floor trap. | Space named Kitchen and its `FinishCeilingHeight`. Where the IFC has only overall volume height, a short volume is flagged for review and a tall volume is inconclusive. Check the section for slab underside and the trap exception. |
| Bathroom and WC height | §9.4.2, printed p. 154 (PDF p. 176). At least 2.10 m to the lowest slab underside. | Bath, WC, or combined space. Same height measurement approach as for kitchens. |
| Bathroom and WC dimensions | §9.4.1(i)–(iii), printed p. 154 (PDF p. 176). Independent bath 1.00 × 1.20 m. Independent WC 0.90 × 0.90 m. Combined bath and WC at least 1.50 m² with at least 1.00 m width. | Label the IFC spaces `Independent Bath`, `WC`, or `Bath + WC`. Generic bath/toilet labels need classification review. The two oriented plan sides are estimated only when the modelled floor nearly fills its enclosing rectangle. For a combined room, the rule prefers declared `NetFloorArea` for area. Verify finished dimensions on plan. |
| Building plinth | §9.1(i), printed p. 153 (PDF p. 175). At least 0.30 m above surrounding ground, or 0.45 m above high flood level where subject to flooding. | Select the applicable datum and enter the signed vertical difference from survey or section. Site drainage and covered parking/garage plinths need separate checks. |
| Exit stair flight riser count | §9.29.3(v), printed p. 166 (PDF p. 188). At most 15 risers per applicable flight. | Opt in only when all exported flights are in the clause's scope. Reads the declared IFC riser count per flight. |

Sections **9.2.1** and **9.3.1** leave ordinary habitable-room and kitchen sizes to the owner's requirements.
The generic 9 m² room rule remains an optional custom check. Checks for particular housing schemes and other
occupancies need their own applicability and measurements. The source badge confirms the clause and value in this edition.
A model-based screen still needs review for IFC measurement accuracy and missing inputs.

## How every rule reports

For each element a rule looks at, exactly one of these happens:

| Outcome | Meaning | Shown as |
|---|---|---|
| **Pass** | Evaluated and within the limit | green in 3D |
| **Violation** | Evaluated and outside the limit | red in 3D, a row in the table with measured vs required |
| **Not applicable** | The rule does not concern this element (e.g. a bathroom for a habitable-room rule) | grey |
| **Could not check** | Data the rule needs is missing. Never silently treated as a pass or a fail | listed with the reason, and exported as a `could_not_check` row |

Each measured value carries its **source**: `IFC` (declared in the file), `Estimated` (measured from the 3D geometry, a fallback where the evaluator permits it) or `Entered` (typed under Project details).
A message always says which one it used, so a reader can judge how far to trust it.

The optional habitable-room checks classify a room by its **name** (Name + LongName + ObjectType) because IFC does not say which rooms are habitable. Two keyword lists, both editable in the UI,
decide it: a name containing an *exclude* word is never judged (exclusion wins); otherwise a name containing a *habitable* word is judged; otherwise the room is not applicable;
a room with no name at all cannot be classified and is "could not check".

## Optional checks with placeholder limits

The following eight checks are off by default. Their editable defaults are screening placeholders.
The open questions are tracked in [TODO-VERIFY.md](TODO-VERIFY.md).

### 1. Door clear width (`door-clear-width`)

*Egress. UDCPR 2020 (placeholder clause).* Every door must be at least the minimum width.

| Parameter | Placeholder | Notes |
|---|---|---|
| `minWidthMm` | 800 | The limit. A door exactly at the limit passes. |
| `clearWidthDeductionMm` | 0 | IFC `OverallWidth` is the overall width, not the clear opening. Subtract a frame allowance here if the regulation means clear width. |
| `allowGeometryFallback` | on | Use the width measured from the mesh when the IFC declares none. |

**Width source, in order:** declared `OverallWidth` → width measured from the door's mesh → *could not check*. A declared width of zero or less is treated as absent (an exporter error).
**Honest limit:** a mesh-measured width includes the frame and trim and overstates the opening (measured on the Duplex sample: +152 mm). It is labelled *Estimated* and should not be taken as proof of compliance.

### 2. Habitable room minimum area (`habitable-room-min-area`)

*Room size. UDCPR 2020 (placeholder clause).* Every habitable room must have at least the minimum floor area.

| Parameter | Placeholder | Notes |
|---|---|---|
| `minAreaMm2` | 9 m² (shown in m² in the UI) | The limit. |
| `habitableKeywords` / `excludeKeywords` | bedroom, living, dining, study ... / toilet, bath, kitchen, corridor, roof ... | Editable word lists (see above). |
| `allowGeometryFallback` | on | Measure the area from the room volume when no `NetFloorArea` is declared. |

**Area source, in order:** declared `NetFloorArea` → floor area measured from the room's volume (projected area of its bottom faces, so an L-shaped room is measured correctly) → *could not check*.
In the real test files only the sports hall (a test-only file) declares `NetFloorArea`; the demo Duplex relies entirely on the geometry fallback.

### 3. Minimum ceiling height (`min-ceiling-height`)

*Height. UDCPR 2020 (placeholder clause).* Every room (except excluded names such as roof, shaft, lift) must have at least the minimum height.

| Parameter | Placeholder | Notes |
|---|---|---|
| `minHeightMm` | 2400 | The limit. |
| `excludeKeywords` | roof, shaft, lift, void, stair | Rooms never checked. |
| `allowGeometryFallback` | on | Use the height of the room volume. |
| `allowStoreyFallback` | on | Last resort: storey-to-storey elevation difference. |

**Height source, in order (first that exists wins):** `FinishCeilingHeight` (closest to a clear height) → `Height` (gross, can overstate) → height of the room volume → storey-to-storey height (gross, includes the slab).
The message names the source; a pass from a weaker source is weaker evidence. No source at all → *could not check*.

### 4. Stair riser height and tread depth (`stair-riser-tread`)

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

### 5. Window-to-floor area ratio (`window-floor-area-ratio`)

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

## Plot rules (6 to 8): the whole building

These report against the **IfcBuilding**, listed as "Whole building" at the top of the results. It has no single place in 3D, so it gets no pin and is
left out of pin numbering. They read **Project details** (plot area, permissible FSI, an extra height limit, the building height), which IFC files
rarely hold: none of the five sample files does. A missing value makes the rule *could not check*, naming the field to fill in. Empty fields are
prefilled from `Pset_SiteCommon` when a file declares it.

They share the **building figures** (`src/lib/rules/building-figures.ts`), also shown under *Building data*:

| Figure | Measured as | Bias |
|---|---|---|
| Ground storey | the storey whose elevation is closest to 0 | none known; null when no storey has an elevation |
| Ground level | bottom of the ground storey's walls (else rooms), in geometry coordinates | storey elevations are not used: they can be offset from the geometry (the sports hall sample by -6.4 m) |
| Height | top of every element on a storey, minus ground level | **overstates**: includes parapets and roof structures |
| Floor area per storey | area **covered** by the storey's FLOOR / BASESLAB slabs, overlaps counted once (50 mm raster) | **overstates**: gross, includes walls, shafts, balconies. Finish-layer slabs are not double counted |
| ...if the file has no typed floor slabs | sum of room areas, roof / void / shaft rooms left out | **understates**: no walls |
| Footprint | floor area of the ground storey | ignores upper-floor projections |

The area method is chosen **once per model**: if the file has typed floor slabs, a storey without one has no floor area (the Duplex roof storey's
135 m² "roof volume" room is not floor area).

### 6. Building height (`building-height-max`)

*Planning. UDCPR 2020 (placeholder clause).* The building must not be taller than `maxHeightMm` (placeholder 15,000 mm), or than the
**extra height limit** under Project details if that is lower (e.g. an airport height NOC). The height is the one entered under Project details,
else the estimate above (`allowGeometryFallback`). The message says which limit governed.

### 7. FSI (`fsi-max`)

*Planning. UDCPR 2020 (placeholder clause).* Built-up area / plot area must not exceed the **permissible FSI entered under Project details**.
It is entered, not computed, because it depends on road width, zone, premium FSI, TDR and ancillary FSI. Basements (storeys below the ground
storey) are left out unless `includeBasements` is on, and a note lists what was left out. Shown as a plain factor (1.37), not a percentage.

### 8. Ground coverage (`ground-coverage-max`)

*Planning. UDCPR 2020 (placeholder clause).* Footprint / plot area must not exceed `maxCoverageRatio` (placeholder 50%). **Open question:**
UDCPR may control coverage through marginal distances only. If no percentage limit applies, this rule is to be deleted (TODO-VERIFY 8.1).

---

## Adding or changing a rule

*Changing a value:* edit it in the UI (live) or in `rules.config.json` (the shipped default). Values are validated; a bad value names the allowed range and the last valid value stays in use.
*Verifying a rule:* follow [`TODO-VERIFY.md`](TODO-VERIFY.md), then set `"verified": true` and update the test in `config.test.ts` that asserts "every rule is unverified".
*A new rule of an existing kind* (e.g. a kitchen minimum area): add an entry to `rules.config.json` that reuses an `evaluatorId` with different keywords and thresholds. No code change.
*A new kind of rule:* add a pure evaluator in `src/lib/rules/evaluators/`, register it in `registry.ts`, add its entry and `paramMeta` (the UI form is generated from it), and write a passing and a failing test.
