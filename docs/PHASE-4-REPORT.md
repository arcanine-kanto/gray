# Phase 4 report: the rule engine and the first two rules

## What exists

| Piece | Where | Role |
|---|---|---|
| Types | `src/lib/rules/types.ts` | `RuleDefinition` (data), `RuleEvaluator` (code), `Finding`, `Violation`, `RuleResult`, `ComplianceReport` |
| Engine | `src/lib/rules/engine.ts` | `runRules(model, rules, generatedAt)`: runs enabled rules, never lets one failure stop the rest |
| Config | `rules.config.json` + `config.ts` | the data half of every rule; validated field by field on load |
| Registry | `registry.ts` | `evaluatorId` -> evaluator function |
| Rule 1 | `evaluators/door-clear-width.ts` | door width, `OverallWidth` first, mesh as fallback |
| Rule 2 | `evaluators/habitable-room-min-area.ts` | room area by name, `NetFloorArea` first, mesh floor area as fallback |
| Fixtures | `src/lib/domain/fixtures/` | builders, a compliant house, a deliberately non-compliant house + `NON_COMPLIANT_EXPECTATIONS` |

## Design decisions (and the paper behind each)

| Decision | Why | Literature |
|---|---|---|
| **Rules are data + a small evaluator.** Thresholds, clause, severity and on/off live in JSON; changing a threshold needs no code change (tested). | Transparent, editable, auditable rules. | [1], [5] |
| **A violation carries its explanation**: measured value, required value, unit, rule, clause reference, and where the number came from (`ifc` or `geometry`). | The user can see why, and judge how far to trust it. | [1] |
| **Four outcomes per element, not two**: checked (pass/fail), *skipped* (data missing), *not applicable* (rule does not concern it), plus *fallback* (checked but estimated). | A missing value is never silently a pass or a fail; "it is a bathroom" is not a data problem. Every element is accounted for exactly once (tested). | [4] |
| **Evaluators return plain `Finding`s; the engine adds rule name, clause and severity.** (Refines the plan, where the evaluator returned full violations.) | Evaluators stay pure and ignorant of presentation; the clause lives in exactly one place (the config). | n/a |
| **`verified` flag per rule**, `false` until a person checks clause and thresholds. | Lets the UI warn that values are placeholders, from data rather than by guessing from text. | n/a |
| **Room "habitable" status comes from keyword lists in the rule's parameters**, exclusion wins, an unrecognised name is *not applicable* (not judged). | IFC does not say which rooms are habitable; names are free text. Better to not judge than to judge wrongly. | [4] |
| **Config is validated as untrusted input** and reports every problem at once. | It will be edited in the UI. | n/a |

Refinements to the approved plan (all small): `RuleOutcome` gained `fallbackElementIds` and `notApplicableElementIds`;
`RuleResult` gained `error`; `RuleDefinition` gained `verified`; `ParamMeta.unit` became `kind` (it also describes booleans and word lists).

## What the rules do on the real files (placeholder thresholds: 800 mm, 9.0 m2)

| File | Door rule | Room rule | Rules took |
|---|---|---|---|
| Duplex apartment | 14 checked (all from IFC), **4 violations** (762 mm doors) | 6 checked (2 living rooms, 4 bedrooms), **all 6 by geometry fallback** (no `NetFloorArea` in the file), 0 violations, 15 not applicable | 13 ms |
| Sports hall | 21 checked, 5 violations (615 / 715 mm internal doors) | 0 checked, **48 not applicable**: the room names are Dutch ("kleedkamer", "gymzaal"), so no English keyword matches | 1 ms |
| Simple building (IFC4) | no doors | 1 room checked by geometry, the hallway not applicable | 1 ms |

The sports-hall result is the keyword limitation made visible, not a bug: a test shows that adding the Dutch words to the data makes the rule apply
and use the declared areas, with no code change. Whether a Duplex door of 762 mm is a real violation depends on the real minimum
(see `docs/TODO-VERIFY.md`).

## How it was tested

- 83 new tests (150 in total), each rule with passing and failing cases, boundaries, fallbacks and bad parameters.
- The engine is checked on the non-compliant house against `NON_COMPLIANT_EXPECTATIONS` (exact element ids), on the compliant house (no violations), and for purity
  (inputs deep-frozen; same answer twice).
- **Mutation checks**: I broke the code on purpose and confirmed a test failed each time: preferring geometry over the declared value (6 tests failed), ignoring the
  `enabled` flag (2), never applying the exclude list (1), inherited object keys like `"constructor"` accepted as evaluators (1), forgetting to record checked rooms (7),
  float-noise tolerance removed (1), tolerance made 5 mm too lenient (1), frame allowance ignored (1). One mutation survived (`<` to `<=` in the comparison) and is
  an *equivalent* mutant: the 1e-6 tolerance already makes them indistinguishable at the boundary.
- One test of mine was wrong, not the code (it expected a 10.5 m2 room to fail a 10 m2 minimum). The code's answer was right; the test was fixed.
- End to end on the real Duplex, sports hall and simple-building files, with expectations computed independently from the parsed model.

## Known limitations

- Both rules apply one threshold to all doors / all rooms. If the regulation differs by door or room type, each category needs its own rule definition (the evaluators are reusable); see TODO-VERIFY 1.3 and 2.3.
- Room classification is by name only, in the languages of the keyword lists. A generic name ("Room", "Atrium") is left unjudged.
- A width measured from the mesh usually overstates a door's opening (it includes frame and trim), so a *pass* based on geometry is weaker evidence than a *fail*; such doors are listed in `fallbackElementIds` so the UI can show them as estimated.
- The UI does not run the engine yet (Phase 5: highlighting, results table).
