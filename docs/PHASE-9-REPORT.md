# Phase 9 report: plot rules for PMC / PCMC (height, FSI, ground coverage)

What was built: a *Project details* form (plot area, permissible FSI, extra height limit, building height), building figures measured from the model
(height, floor area per storey, footprint), three whole-building rules, and whole-building results in the table, details, CSV and JSON.
Plan and decisions D1 to D5: [`PHASE-9-PLAN.md`](PHASE-9-PLAN.md). Why it is built this way: [`DECISIONS.md`](DECISIONS.md) 18 to 21.

How it was verified: Vitest (362 tests in all, including new ones for: parser on the Duplex, sports hall and simple-building samples; building figures and the three evaluators on
mock models; exports; an end-to-end Duplex check), `tsc`, `eslint` (architecture boundaries) and `next build`. Mutation checks: 12 deliberate breaks
(6 in the figures, 6 in the evaluators), each caught by at least one test. **Not verified: the new form and tables in a browser** (not run this phase).

## What the sample files contain

| File | Plot values (`Pset_SiteCommon`) | Floor slabs | Notes |
|---|---|---|---|
| Duplex (IFC2x3) | none | 20 FLOOR + 1 ROOF | Mirrored pair of flats; a structural slab plus finish slabs per flat |
| Sports hall (IFC4) | set present, holds only a "Reference" label | 23 FLOOR + 1 ROOF | 15 mm tile slabs over the structural floor; geometry 6.4 m below the declared elevations |
| Simple building (IFC4) | none | 3, no PredefinedType | Falls back to room areas |

So **no sample declares plot data**: the form is the real source, and the prefill from `Pset_SiteCommon` is tested only on mock data.

## Duplex figures

| Figure | Value | Check |
|---|---|---|
| Ground storey | Level 1 (elevation 0) | |
| Height | 6.63 m (6,762 − 127 mm) | wall base to the highest point, includes the roof |
| Level 1 floor area | 181.0 m² | slab sum 307.1 m² (overlaps), rooms 126.3 m² (no walls): covered area sits between |
| Level 2 floor area | 118.4 m² | |
| T/FDN, Roof | 0 m² | foundation storey is a basement; the roof storey has only a roof slab and a "roof volume" room |

With the placeholder rules the demo still shows 6 violations (height passes). With a 250 m² plot and permissible FSI 1.1: FSI 1.20 and coverage 72%, both flagged.

## Deviations from the plan

- `runRules(model, rules, generatedAt, project?)`: the project is the optional **last** argument (default: nothing entered), not the second, so the 35 existing calls stay unchanged. Evaluators take it as an optional third argument for the same reason.
- Whole-building rows are labelled "Whole building" through the element index (CSV `element_description`), not a new `element_type` column.
- The plan said one sample has `Pset_SiteCommon` plot values; it has the set, but no plot values in it.

## Known limits

- Building figures are estimates (see `RULES.md`): height includes parapets; floor area is gross with no UDCPR exclusions.
- Ground coverage may not exist as a percentage limit in UDCPR for this case (TODO-VERIFY 8.1).
- Setbacks, parking and the NOC checklist are not built.
