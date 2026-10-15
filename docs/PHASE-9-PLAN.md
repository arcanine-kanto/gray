# Phase 9 plan: plot-level rules for PMC / PCMC (height, FSI, ground coverage)

Status: **built** with the defaults in section 9 accepted. What was done and how it was checked: [`PHASE-9-REPORT.md`](PHASE-9-REPORT.md).

## 1. Why this phase

The five v1 rules check single elements (a door, a room, a stair flight). The checks that decide a building permission in Pune
are about the **building on its plot**: how tall it is, how much floor area it builds (FSI), how much of the plot it covers, how far it
stands from the boundaries. They need facts the IFC file usually does not hold:

| Fact | In our 5 sample files | Consequence |
|---|---|---|
| Plot area, permissible FSI, height limit (`Pset_SiteCommon`) | 0 of 5 (the sports hall has the set, but only a "Reference" label in it) | The user must be able to enter them |
| Floor slabs with `PredefinedType` FLOOR / BASESLAB | Duplex: 20 FLOOR + 1 ROOF; sports hall: 23 + 1 | Gross floor area can be measured from slabs |
| Plot boundary | 0 of 5 | Setbacks cannot be checked yet (section 8) |

This phase also delivers the building **height** and **gross floor area** that the NOC checklist (next phase) needs as triggers.

## 2. Scope

**In:** a small *Project details* form; building figures measured from the model (height, gross floor area per storey, ground
footprint); three rules: maximum building height, maximum FSI, maximum ground coverage; results for the whole building shown and
exported separately from per-element results.

**Out (later phases):** computing permissible FSI from road width, zone, premium FSI and TDR (the user enters the permissible FSI
instead, see decision D1); setbacks / marginal open spaces (need a plot boundary); parking; NOC checklist; PMC vs PCMC differences.

## 3. New domain data (`src/lib/domain/`)

### 3.1 Project details: entered by the user, never guessed

```ts
// src/lib/domain/project.ts
export interface ProjectInfo {
  /** Plot area from the 7/12 extract or sanctioned layout. */
  plotAreaMm2: Mm2 | null;
  /** Permissible FSI for this plot (base + premium + TDR as applicable), from the architect's area statement. */
  permissibleFsi: number | null;
  /** An extra height limit from outside the building rules, e.g. an AAI height NOC near Lohegaon. Optional. */
  heightLimitMm: Mm | null;
  /** Building height as the architect measures it per the regulation. Optional: overrides the estimate from the model. */
  declaredHeightMm: Mm | null;
}
```

`null` means "not entered", and a rule that needs it reports **could not check: enter the plot area under Project details**, the same
way missing IFC data is handled now (decision 4 in `DECISIONS.md`). If the file has `Pset_SiteCommon.TotalArea`,
`FloorAreaRatio` or `BuildingHeightLimit`, the form is prefilled from them and says so; what the user types wins.
(Confirm the exact property names against the IFC4 documentation before relying on them.)

### 3.2 Additions to `BuildingModel` (filled by the parser, still the only code touching web-ifc)

```ts
export interface Slab extends ElementBase {
  kind: "slab";
  /** IfcSlab.PredefinedType: "FLOOR", "BASESLAB", "ROOF", "LANDING", ... or null. */
  predefinedType: string | null;
}

export interface BuildingModel {
  // ...existing fields...
  slabs: Slab[];
  /** The IfcBuilding, so whole-building results have an id and a GlobalId to report against. */
  building: { id: string; ifcGlobalId: string; name: string } | null;
  /** Bounds of all drawable elements (not IfcSite, IfcSpace, openings), in the same coordinates as element bboxes. */
  buildingBounds: Box3 | null;
}
```

`footprintAreaMm2` on `GeometryDims` already measures a slab's plan area, so no new geometry code is needed.

## 4. Building figures (`src/lib/rules/building-figures.ts`, pure)

| Figure | How it is measured | Source tag | Known bias |
|---|---|---|---|
| Height | `declaredHeightMm` if entered (`user`); else top of `buildingBounds` minus ground level (`geometry`). Ground level = lowest Z of the walls on the ground storey (the storey nearest elevation 0) | `user` / `geometry` | Geometry includes parapets, stair cabins and lift rooms, which the regulation may exclude: **overstates**, so it errs towards flagging |
| Gross floor area per storey | Sum of `footprintAreaMm2` of FLOOR and BASESLAB slabs on that storey. Fallback: sum of room areas (declared, else geometry) | `geometry` | Slabs: includes balconies, shafts and stair wells the regulation may exclude from FSI (**overstates**). Rooms: excludes walls (**understates**, flagged in the message) |
| Total built-up area | Sum over storeys at or above ground level (basements switchable, see D4) | as above | as above |
| Ground footprint | Gross floor area of the ground storey | `geometry` | Ignores upper-floor projections |
| Achieved FSI | Total built-up area / plot area | inherits | inherits |

`ValueSource` gains `"user"`, so every message still says where its number came from (decision 7).

The figures are shown in the results panel as a small **Building figures** table, so an architect can compare them with their own area
statement. This table is useful even when a rule is switched off.

## 5. Rules (`rules.config.json`, new category `"planning"`)

| id | Measured | Required | Params (all PLACEHOLDER) |
|---|---|---|---|
| `building-height-max` | height | the lower of `maxHeightMm` and the user's `heightLimitMm` | `maxHeightMm`, `allowGeometryFallback` |
| `fsi-max` | achieved FSI | user's `permissibleFsi` | `includeBasements` |
| `ground-coverage-max` | footprint / plot area | `maxCoverageRatio` | `maxCoverageRatio` |

Each gets rows in `TODO-VERIFY.md`. One question is open for ground coverage: UDCPR may control coverage through margins rather than a
percentage for some plot types. **If no percentage limit applies to PMC/PCMC residential plots, the rule is dropped, not invented.**

## 6. Engine and type changes

- `RuleEvaluator = (model, params, project: ProjectInfo) => RuleOutcome`. The five existing evaluators ignore the third argument
  (TypeScript allows this), so they do not change.
- `runRules(model, project, rules, generatedAt)`. `ComplianceReport` stores the `ProjectInfo` used, and the JSON export includes it,
  for the same reason it already includes the rules (decision 15).
- Unit `"factor"`, shown as `1.10` (FSI). `"ratio"` is already shown as a percentage, which would print FSI 1.1 as "110%".
- **Whole-building findings** use `model.building.id`. That element has no mesh, so the viewer draws no pin for it (`setPins` already
  skips ids without a mesh). They are also **left out of pin numbering**, otherwise pin 1 would be invisible in 3D. The results
  panel lists them at the top in a **Whole building** block; the CSV export marks them with `element_type = IfcBuilding`.

## 7. UI

A new left-panel section **2. Project details**, between *Model* and *Rules* (which becomes 3): four optional number fields in
m² and m (plot area, permissible FSI, height limit, building height). Each field has one help line saying where the number comes
from. Editing a field re-runs the rules, the same way editing a threshold does now (`changeRules` in `app-shell.tsx`). The
existing m/mm conversion patterns in `param-field.tsx` are reused. No new libraries.

## 8. Order of work and checks

| Step | Deliverable | Check |
|---|---|---|
| 1 | Parser: `slabs`, `building`, `buildingBounds` | Extraction tests on the Duplex and sports hall; slab counts match the grep counts in section 1 |
| 2 | `building-figures.ts` | Unit tests with mock models (fixtures/builders); Duplex figures printed and compared by hand with its drawings; mutation checks |
| 3 | `ProjectInfo`, engine signature, `"user"` source, `"factor"` unit | Existing 5-rule tests pass unchanged |
| 4 | Three evaluators + config + `TODO-VERIFY.md` rows | Per rule: pass, fail, skipped when input is missing, user value beats geometry |
| 5 | Whole-building results in table, details, CSV/JSON | Export tests; pins unchanged for element findings |
| 6 | Project details form + Building figures table | `pnpm build && pnpm start`, Duplex in the browser, typing values updates results |
| 7 | Docs: `RULES.md`, `DECISIONS.md` (D1–D4 below), README, `PHASE-9-REPORT.md` | — |

Each step ends with `pnpm typecheck && pnpm lint && pnpm test`. Lint already forbids `rules/` and `domain/` from importing React,
three.js or web-ifc. The new files must respect that.

**Setbacks (later):** need the plot boundary. Options, in order of preference: an `IfcSite` footprint if the file has one; a
rectangle typed into Project details, positioned relative to the building; a DXF of the plot. Required margins depend on height
and road width, both known after this phase.

## 9. Decisions to confirm (defaults in bold)

| # | Question | Default | Why |
|---|---|---|---|
| D1 | Permissible FSI: computed or entered? | **Entered by the user** | Under UDCPR it depends on road width, zone, premium FSI, TDR and ancillary FSI. Computing it wrongly is worse than asking. A road-width table can come later |
| D2 | Gross area from slabs or rooms? | **Slabs, rooms as fallback** | Closer to built-up area; the bias is towards flagging, and it is labelled |
| D3 | Ground coverage rule if UDCPR has no % limit for the case | **Drop it** | Same policy as decision 9: no invented law |
| D4 | Basements in FSI | **Excluded by default, switchable** | Often excluded when used for parking/services; verify |
| D5 | Remember Project details between visits | **No** (enter per session) | Values belong to one project; avoids stale plot data on the next file |
