# Phase 6 report: the remaining rules, rule toggles and editable thresholds

## What exists

| Piece | Where |
|---|---|
| Rule 3: minimum ceiling height | `src/lib/rules/evaluators/min-ceiling-height.ts` |
| Rule 4: stair riser height and tread depth | `evaluators/stair-riser-tread.ts` |
| Rule 5: window-to-floor area ratio | `evaluators/window-floor-area-ratio.ts` (+ `spatial.ts`, `room-classification.ts`, shared with rule 2) |
| Notes channel (data-quality remarks per element) | `RuleOutcome.notes` -> `RuleResult.notes` -> details card |
| Threshold editing (pure) | `src/lib/rules/param-editing.ts` |
| Rules panel UI | `src/components/panels/rules-panel.tsx`, `param-field.tsx` |

All five v1 rules are now in `rules.config.json`, each with placeholder thresholds and a `TODO: verify` clause; the new ones are listed in `docs/TODO-VERIFY.md`.

## The rules

| Rule | Value used, in order of preference | Honest limitation |
|---|---|---|
| **Ceiling height** | IFC `FinishCeilingHeight` -> IFC `Height` (gross) -> height of the room's 3D volume -> storey-to-storey elevation (gross) | Every source after the first overstates a clear height, and the message says which was used. |
| **Stair riser** (max) | IFC `RiserHeight`, **cross-checked** against geometry (total rise / number of risers); if they disagree by more than a tolerance the declared value is not trusted and geometry is used, with a note | The geometry estimate is good to a few percent. |
| **Stair tread** (min) | IFC `TreadLength` only | No reliable way to measure a tread from a flight's bounding box, so a missing tread is a note ("not checked"), not a guess. |
| **Window share** | floor area: `NetFloorArea` or measured; windows: IFC space-boundary links if the room has any, else found by position; window area: declared width x height, else measured | Windows found by position are an upper bound (a neighbour's window may be included), so such a pass is weaker than a fail. |

## Findings from real data that shaped the design

1. **Window linking, measured on the Duplex** (8 rooms have IFC window links): at 150 mm tolerance or more, matching by position **never missed** a window the IFC links (0 missed),
   but in 4 of those 8 rooms it also found extra windows. So: use the IFC links when a room has any (precise); otherwise use position and call the result an upper bound. Default tolerance 300 mm.
   (An empty link list `[]` is treated like no links: real exports link rooms to walls, rarely to windows.)
2. **The Duplex's stair data is wrong, and the rule survives it.** Declared `RiserHeight` 636 mm and `TreadLength` 820 mm are both about 3.3 times too big (feet-converted numbers in a metre file).
   A rule trusting them would call both flights 3x too steep and, worse, *pass* the tread (820 > 250), hiding the bug. The cross-check rejects the riser, and because the ratio is close to 3.28 (feet per metre) it
   also refuses the tread. The details card tells the user exactly this.
3. **That Duplex result sits 1 mm over the placeholder limit** (191 mm measured, 190 mm placeholder). A violation that close to a limit rests on an estimate that is only good to a few percent.
   This is recorded as an open question (TODO-VERIFY 4.6) rather than hidden.

## Results on the real files (placeholder thresholds)

| File | Ceiling height | Stairs | Window share |
|---|---|---|---|
| Duplex | 19 rooms checked (all from the 3D volume), 0 violations, 2 not applicable (roof, stair) | 2 flights: both declared values rejected; riser estimated at 191 mm; 2 violations | 6 rooms checked, windows linked by the IFC, 0 violations |
| Sports hall | 48 rooms checked from the declared `Height`, 0 violations | no stairs | 48 not applicable (Dutch room names) |
| Simple building | 2 rooms at 2,200 mm: 2 violations | no stairs | the file has no windows, so the living room fails, and says "no windows found near the room" |

On the built-in demo (all five rules): 9 violations on 5 elements, 3 elements that could not be checked, 4 not applicable.

## The UI

- The "2. Rules" panel lists the five rules, each with an on/off switch, a "Placeholder" badge while unverified, and its live violation count.
- "Settings" under each rule shows its parameters, generated from `paramMeta` (no per-rule UI code): numbers with units (**areas in m², ratios in %**, a decimal comma is accepted), switches, and comma-separated word lists.
- A value is applied only if valid. A half-typed or out-of-range number shows an error naming the allowed range, and **the last valid value stays in use**.
- Results, the 3D colours and the placeholder banner update immediately. With every rule off, the results say so and the 3D view returns to the file's own colours.
- "Reset all rules to defaults" restores everything, fields included.
- Edits made **before** a file is loaded are respected when the (asynchronous) load finishes.

## Design decisions

| Decision | Why |
|---|---|
| A **notes channel** separate from violations and skips. | "How a value was obtained" and "what was not trusted" are neither a pass, a fail nor a skip, but a reader needs them to judge the result. Same idea as explainable, traceable results in [1]. |
| **Distrust declared values that contradict the geometry**, and use the measurement, visibly. | A silent trust in a wrong attribute makes a false violation (or a false pass). Incomplete or inconsistent model data is the normal case, not the exception [4]. |
| Shared `classifyRoom` for rules 2 and 5. | One definition of "habitable" in the code; the keyword lists stay data in each rule. |
| Parameter display units are converted in one pure module and round-trip tested. | Users think in m² and %, the model stores mm² and a ratio. One boundary, one place to be wrong. |
| Rules edited by the user are kept in React state, not saved; "Reset" restores the file's defaults. | As agreed in the plan (no persistence across reloads). |

## How it was verified

- **72 new unit tests (236 in total):** each of the three rules has pass, fail, boundary, every fallback, bad parameters and the data traps; the fixture expectations list exact element ids for all five rules;
  the editing helpers round-trip every shipped parameter through its own validation.
- **Mutation checks:** I broke the new code on purpose in 10 ways (never distrust a declared riser, stop distrusting the tread, invert the riser comparison, ignore the cross-check ratio,
  prefer gross height over finish height, take the wrong storey, never use the IFC window links, halve the ratio, ignore storey or height overlap when matching windows by position).
  Nine were caught at once. **One survived and exposed a real test gap** (nothing tested the height-overlap condition); I added the test and confirmed the mutant is now caught.
- **Browser, production build (31 checks, outside the repo):** per-rule counts, toggling, live re-run, valid / invalid / out-of-range input, m² and % display, decimal comma, boolean settings, reset,
  keyboard (Space on a switch), all-rules-off, the Duplex stair note, edits before a synchronous and an asynchronous load, no overflow on a phone, no console errors. The earlier Phase 2, 3 and 5 browser checks still pass.
- One expected number in my own browser test was wrong (it forgot that raising the door minimum to 900 mm also fails the 800 mm Study door); the app was right.

## Known limitations

- Window-to-room linking by position uses bounding boxes, so an L-shaped room can pick up a neighbour's window. It is labelled, and it can only make a room look better than it is.
- A stair riser estimated from geometry is accurate to a few percent; there is no tolerance band yet (TODO-VERIFY 4.6).
- Ceiling height applies to every room except the excluded names; whether it should apply to all rooms is a regulation question (TODO-VERIFY 3.3).
- Edited rules are not remembered after a page reload.
- The thresholds are still placeholders; nothing here is legal advice.
