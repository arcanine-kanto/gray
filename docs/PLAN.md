# BIM Code Compliance Checker: Project Plan (Phase 0)

Status: **awaiting approval**. No application code exists yet.

A browser-only tool: upload an IFC model, check it against a configurable set of
Maharashtra building-code rules (UDCPR 2020 primary, NBC 2016 for fire/life-safety),
see violations in red in a 3D viewer, read an explanation for each, export a report.

---

## 1. Guiding ideas (the "why" you will be asked in the viva)

| Idea | What it means in this project | Literature |
|---|---|---|
| **Rules as data** | Thresholds, clause refs, severity, enabled flag live in JSON; only the small evaluator is code. Editing a threshold needs no code change. | [1], [5] |
| **Explainable violations** | Every violation says *what* was measured, *what* was required, *which rule/clause*, and *where the number came from* (IFC property vs geometry fallback). | [1] |
| **Don't trust the model** | IFC files are often incomplete. Missing data is reported ("skipped: no width and no geometry"), never silently treated as pass or fail. | [4] |
| **Parser and rules are separate** | Parser = messy, IFC-specific. Rules = clean, pure functions over plain objects, unit-testable with mock data. | [1] |
| **Privacy by design** | IFC files never leave the browser. This also sidesteps Vercel's 4.5 MB request-body limit. | n/a |

Stretch (needs your approval): natural-language-to-rule generation relates to [2], [6], [7]
(LLM-based transformation of code text). The knowledge-graph + LLM direction in [3] and the
ML survey [8] are context only. I won't build anything from them in v1.

---

## 2. Folder structure

```
articuno/
├─ docs/
│  ├─ PLAN.md                  ← this file
│  ├─ TODO-VERIFY.md           ← every placeholder threshold / clause (created in Phase 4)
│  ├─ DECISIONS.md             ← viva notes (Phase 8)
│  └─ RULES.md                 ← one section per rule (Phase 8)
├─ public/
│  ├─ wasm/web-ifc.wasm        ← copied from node_modules (postinstall script)
│  └─ samples/                 ← sample .ifc files + LICENSES.md
├─ src/
│  ├─ app/                     ← Next.js App Router (layout, page, globals.css)
│  ├─ components/
│  │  ├─ ui/                   ← shadcn-generated components
│  │  ├─ viewer/               ← three.js scene (client-only)
│  │  ├─ panels/               ← upload, sample picker, rules list, results table, details
│  │  └─ app-shell.tsx         ← layout + top-level state (useReducer)
│  └─ lib/
│     ├─ domain/               ← NEUTRAL shared types: BuildingModel, etc. (no web-ifc, no three)
│     │  ├─ types.ts
│     │  └─ fixtures/          ← compliant + deliberately non-compliant mock models, builders
│     ├─ ifc/                  ← PARSER LAYER (only place that imports web-ifc)
│     │  ├─ load-ifc.ts        ← orchestrates: open → extract → stream meshes → close
│     │  ├─ units.ts           ← IfcUnitAssignment → mm factors
│     │  ├─ extract/           ← one file per entity group (storeys, spaces, doors, ...)
│     │  ├─ geometry.ts        ← meshes → typed arrays + oriented bounding dims
│     │  └─ report.ts          ← missing-property report
│     ├─ rules/                ← RULE ENGINE (imports only lib/domain)
│     │  ├─ types.ts
│     │  ├─ rules.config.json  ← the data half of every rule
│     │  ├─ evaluators/        ← one pure function per rule + its tests alongside
│     │  ├─ registry.ts        ← evaluatorId → function
│     │  └─ engine.ts          ← runRules(model, ruleDefs) → ComplianceReport
│     └─ export/               ← CSV + JSON report generation (pure)
├─ vitest.config.ts, components.json, next.config.ts, ...
└─ README.md
```

**Dependency rule (enforced by an ESLint `no-restricted-imports` entry):**
`rules/` and `domain/` may not import `web-ifc`, `three`, or `react`.
`viewer/` may not import `web-ifc`. Only `ifc/` touches web-ifc.

`lib/domain/` is a small addition to your layout: the model types are shared by the parser
(produces them) and the rules (consume them), so they need a neutral home.

---

## 3. Data flow

```
 File (browser memory)
   │  Uint8Array
   ▼
 lib/ifc/load-ifc.ts ──(web-ifc WASM, client-only)──►  LoadedModel
                                                         ├─ building: BuildingModel   (plain objects, mm)
                                                         ├─ meshes:   ElementMesh[]   (typed arrays, by element id)
                                                         └─ report:   ExtractionReport (what was missing)
   web-ifc model is CLOSED right after this (frees WASM memory)

 BuildingModel + RuleDefinition[] ──► lib/rules/engine.ts ──► ComplianceReport
                                                                ├─ per-rule RuleOutcome (checked / violations / skipped)
                                                                └─ flat Violation[] + summary

 ElementMesh[] + ComplianceReport ──► viewer (red / green / grey) + results table + export
```

Two deliberate choices:

1. **The parser closes the web-ifc model after one pass** and hands plain typed arrays to the
   viewer. So the viewer needs no web-ifc, disposal is only three.js geometry/material, and rules
   can never accidentally call web-ifc.
2. **The parser supplies facts, rules decide policy.** For a door the parser gives both
   `declaredWidthMm` (from IFC) and `geometryDims` (from the mesh). The *rule* chooses "declared
   first, geometry fallback" and writes the fallback into the message. That policy is then visible
   and unit-testable instead of buried in the parser.

---

## 4. Units: the one conversion point

- The parser reads `IfcUnitAssignment` → length unit (SI with prefix, e.g. MILLI METRE, or a
  conversion-based unit such as foot/inch) and area unit. It computes `toMm` once.
- All declared values (`OverallWidth`, quantities, storey elevation) are multiplied by `toMm`
  when extracted. Everything downstream is **mm / mm²**. No metres anywhere in `domain/` or `rules/`.
- Geometry streamed by web-ifc applies a "linear scaling factor" by default. **To verify in Phase 2**
  against real files (what unit does the output come out in?) before deciding the geometry
  multiplier. Wrong assumption here would silently break every geometry fallback, so this gets a test
  using an actual file with non-mm units.
- If the unit assignment is missing, assume mm, and record that assumption in the extraction report.

---

## 5. TypeScript interfaces

### 5.1 Normalized domain model (`src/lib/domain/types.ts`)

```ts
/** All lengths are millimetres, all areas square millimetres. */
export type Mm = number;
export type Mm2 = number;

export interface Vec3 { x: Mm; y: Mm; z: Mm }          // IFC world coordinates, Z is up
export interface Box3 { min: Vec3; max: Vec3 }

/** Size from geometry, measured in the element's plan-oriented frame (so a door
 *  rotated 30° in plan still reports its true leaf width, not its AABB width). */
export interface GeometryDims {
  widthMm: Mm;    // longer horizontal side
  depthMm: Mm;    // shorter horizontal side (thickness)
  heightMm: Mm;   // vertical extent
  footprintAreaMm2: Mm2;  // plan area of the oriented footprint
}

export interface ElementBase {
  id: string;             // unique within this model; String(expressId)
  expressId: number;      // web-ifc handle; the viewer maps meshes by this
  ifcGlobalId: string;    // IFC GlobalId, for reports (may be "" in broken files)
  name: string;           // Name, or "<IfcType> #<expressId>" if absent
  ifcType: string;        // e.g. "IfcDoor"
  storeyId: string | null;
  bbox: Box3 | null;      // null if the element has no geometry
  geometryDims: GeometryDims | null;
}

export interface Storey extends ElementBase {
  kind: "storey";
  elevationMm: Mm | null;
}

export interface Space extends ElementBase {
  kind: "space";
  /** Text used to classify the room (LongName / Name / ObjectType / category). */
  classificationText: string;
  declaredNetFloorAreaMm2: Mm2 | null;   // Qto_SpaceBaseQuantities.NetFloorArea
  declaredHeightMm: Mm | null;           // Qto_SpaceBaseQuantities.Height / FinishCeilingHeight
  /** IDs of windows bounding this space via IfcRelSpaceBoundary; null = no such data in file. */
  boundaryWindowIds: string[] | null;
}

export interface Door extends ElementBase {
  kind: "door";
  declaredWidthMm: Mm | null;            // IfcDoor.OverallWidth
  declaredHeightMm: Mm | null;           // IfcDoor.OverallHeight
  isExternal: boolean | null;            // Pset_DoorCommon.IsExternal
}

export interface Window extends ElementBase {
  kind: "window";
  declaredWidthMm: Mm | null;
  declaredHeightMm: Mm | null;
}

export interface StairFlight extends ElementBase {
  kind: "stairFlight";
  riserCount: number | null;
  declaredRiserHeightMm: Mm | null;
  declaredTreadLengthMm: Mm | null;
}

export interface Wall extends ElementBase {
  kind: "wall";
  isExternal: boolean | null;
}

export interface BuildingModel {
  fileName: string;
  ifcSchema: string;                     // "IFC2X3" | "IFC4" | "IFC4X3" ...
  projectName: string;
  unitsAssumed: boolean;                 // true if no unit assignment was found
  storeys: Storey[];
  spaces: Space[];
  doors: Door[];
  windows: Window[];
  stairFlights: StairFlight[];
  walls: Wall[];
}

/** Phase 3 deliverable: what was missing, per entity and field. */
export interface ExtractionReport {
  counts: Record<string, number>;                         // "IfcDoor" → 12
  missing: { entity: string; field: string; missing: number; total: number }[];
  notes: string[];                                        // e.g. "no IfcUnitAssignment; assumed mm"
}

/** What the viewer needs. Plain arrays, no web-ifc or three types. */
export interface ElementMesh {
  elementId: string;                     // BuildingModel element id
  positions: Float32Array;               // xyz, mm, Z up in model space
  indices: Uint32Array;
  baseColor: [number, number, number];   // IFC colour, for "unchecked" tint if wanted
}
```

Why `declared*` vs `geometryDims`: it keeps provenance honest. A rule can say "width 750 mm *(from
geometry; OverallWidth missing)*". Why `string` ids when the viewer needs `expressId`: the string `id`
is what rules/reports use, so mock models in tests don't need to fake web-ifc handles.

### 5.2 Rule, evaluator, violation (`src/lib/rules/types.ts`)

```ts
export type Severity = "error" | "warning" | "info";
export type RuleCategory =
  | "egress" | "room-size" | "height" | "stairs" | "light-ventilation" | "fire-life-safety";
export type Unit = "mm" | "mm2" | "ratio" | "count";
export type ParamValue = number | string | boolean | string[];
export type RuleParams = Record<string, ParamValue>;

/** Tells the UI how to render an editable threshold, so no per-rule UI code is needed. */
export interface ParamMeta {
  key: string; label: string; unit: Unit | "text"; min?: number; max?: number; step?: number;
}

/** The DATA half of a rule. Lives in rules.config.json. */
export interface RuleDefinition {
  id: string;                     // "door-clear-width"
  name: string;
  description: string;
  category: RuleCategory;
  standard: "UDCPR 2020" | "NBC 2016";
  clauseRef: string;              // "TODO: verify against UDCPR 2020 (Maharashtra)"
  severity: Severity;
  enabled: boolean;
  params: RuleParams;             // { minWidthMm: 800 }   ← PLACEHOLDER values
  paramMeta: ParamMeta[];
  evaluatorId: string;            // key into the evaluator registry
}

/** The CODE half of a rule. Pure: same input → same output, no globals. */
export type RuleEvaluator = (model: BuildingModel, params: RuleParams) => RuleOutcome;

export interface Violation {
  ruleId: string;
  elementId: string;
  ifcGlobalId: string;
  elementName: string;
  measured: number;
  required: number;
  unit: Unit;
  message: string;                // human-readable, includes source and fallback note
  // additions beyond your spec (see §10, Q1):
  comparison: "min" | "max";      // required is a minimum / a maximum
  valueSource: "ifc" | "geometry";
}

export interface SkippedElement { elementId: string; elementName: string; reason: string }

export interface RuleOutcome {
  checkedElementIds: string[];    // everything evaluated, pass or fail → drives green
  violations: Violation[];
  skipped: SkippedElement[];      // couldn't be evaluated (missing data)
}

export interface RuleResult extends RuleOutcome { ruleId: string }

export interface ComplianceReport {
  modelFileName: string;
  generatedAt: string;            // ISO string, passed in so the engine stays pure
  results: RuleResult[];
  violations: Violation[];        // flattened, for the table and export
  summary: { rulesRun: number; elementsChecked: number; violations: number; skipped: number };
}
```

`runRules(model, ruleDefs, now): ComplianceReport` skips rules with `enabled: false`. Each rule's params are
validated at the top of its evaluator (a bad or missing param → clear error, not NaN).

---

## 6. Rules: v1 design notes

All thresholds are **placeholders** and all `clauseRef` strings are `"TODO: verify against UDCPR 2020 (Maharashtra)"`
(or NBC 2016 for fire/life-safety). I won't type a clause number or regulatory value from memory.
Each is listed in `docs/TODO-VERIFY.md` with its rule when the config is first created (Phase 4).

| # | Rule | Reads (preferred) | Geometry fallback | Honest limitation |
|---|---|---|---|---|
| 1 | Door clear width | `IfcDoor.OverallWidth` | `geometryDims.widthMm` | `OverallWidth` is the overall leaf/opening width, **not** true clear width (frame and leaf thickness reduce it). See Q2. |
| 2 | Habitable room min area | `Qto…NetFloorArea` | `footprintAreaMm2` | Which spaces are "habitable" isn't in IFC. Classified by keyword match on name/category, list in params; unmatched spaces are *skipped*, not passed. |
| 3 | Min ceiling / clear height | space `Height` quantity | `geometryDims.heightMm` of space, then storey-to-storey elevation difference (labelled **gross**) | Gross storey height overstates clear height; message says so. |
| 4 | Stair riser & tread | `RiserHeight`, `TreadLength` on `IfcStairFlight` | riser = flight total rise ÷ `riserCount` | Tread depth has no reliable geometry fallback → *skipped* with reason when missing. |
| 5 | Window-to-floor ratio | window width × height; space floor area | window area from `geometryDims` | Linking windows to spaces: `IfcRelSpaceBoundary` if present, else bbox proximity within the same storey (fuzzy, message says which). |

Violation message pattern: `"Door 'D-12' clear width 750 mm is below required 800 mm (rule door-clear-width, <clauseRef>). Value taken from geometry because OverallWidth is missing."`

---

## 7. Viewer design (`src/components/viewer/`)

- Client-only: file has `"use client"`, and is loaded through `next/dynamic(..., { ssr: false })`.
- One `THREE.Mesh` per element (id stored in `userData.elementId`). Simple, raycast-friendly; draw-call
  count is acceptable for small/medium models. If the performance pass in Phase 7 shows a problem, merge
  by status. I'd rather prove it's slow than add complexity now.
- Status colours: **violation = red, checked-pass = green, everything else = translucent grey**, selected = outline/emissive.
  Colours are chosen so red/green is not the only cue (the results table also shows a status icon/text, for colour-blind users).
- Raycaster click → select element → details panel. `OrbitControls` from three's examples; fit-to-model via bounding box.
- `dispose()` on every geometry/material and renderer teardown when a new file loads or the component unmounts.
- Coordinates: IFC is Z-up, three.js is Y-up. Convert once in the viewer (rotate the root group), not in the data.

---

## 8. Phases

Each phase ends with: typecheck, lint, tests, production build → fix → conventional commit → short summary → **stop**.

| Phase | Deliverable | Key checks |
|---|---|---|
| **1** | Next.js + Tailwind + shadcn scaffold, app shell (left / centre / right layout, dark mode, empty state), upload component, README | Builds; keyboard-accessible upload; dark mode toggles |
| **2** | web-ifc init (WASM from `public/wasm`), load → three.js render, dispose on reload, progress state, ≥3 real IFC files | Works in `next build && next start`, not only dev; report any file that fails or looks wrong; measure UI freeze to decide on Web Worker |
| **3** | Full domain extraction + unit conversion, element-count summary UI, `ExtractionReport` | Per-sample missing-property table; unit conversion test on a non-mm file |
| **4** | Rule engine core, `rules.config.json`, rules 1–2, Vitest with mock models, `TODO-VERIFY.md` | Each rule: passing + failing test; engine purity |
| **5** | Colour-by-status, click-select, results table with explanations, non-compliant demo fixture in the UI | Fixture demo shows red/green/grey; table ↔ viewer selection linked |
| **6** | Rules 3–5 with tests, enable toggles, editable thresholds (from `paramMeta`) | Edit threshold → re-run → results change; no code change needed |
| **7** | CSV/JSON export, error and loading states (invalid IFC, empty model, huge file), perf pass | Friendly error for each bad-input case; no crash |
| **8** | Vercel deploy, final README, `DECISIONS.md`, `RULES.md` | Live URL loads WASM and a sample; production headers checked |

---

## 9. Risks and mitigations

| Risk | Impact | Mitigation |
|---|---|---|
| **WASM path breaks in production / on Vercel** | Viewer works in dev, blank on deploy | Serve from `public/wasm/`, point `SetWasmPath`/locate handler at it, test with `next build && next start` each phase; check `Content-Type: application/wasm` on the Vercel preview in Phase 8. |
| **Unit mistakes** (geometry vs properties differ) | Every geometry fallback wrong by 1000× | Single conversion point; verify geometry unit in Phase 2; test with a non-mm file. |
| **Parsing blocks the UI** | Tab freezes on 20–50 MB files | Progress state first; measure; Web Worker only if medium files freeze (web-ifc supports it; moving later is feasible because `load-ifc.ts` is already a single async entry point). |
| **Memory growth** | Crash on reload / large files | Close web-ifc model after extraction; dispose three resources; file-size soft limit with friendly message. |
| **Incomplete real-world IFC** | Rules produce nonsense or crash | `null` for every missing value; rules report *skipped* with reason; extraction report shows gaps per file. |
| **Room classification ambiguity** | Wrong rooms checked | Keyword list is a visible, editable param; unclassified spaces reported as skipped, never silently passed. |
| **Window ↔ space association** | Ratio rule unreliable | Prefer `IfcRelSpaceBoundary`; bbox fallback labelled in the message; documented limitation in `RULES.md`. |
| **Brand-new tooling** (TypeScript 7.0.2, Vitest 5, Next 16, Tailwind 4, shadcn 4) | Setup friction, ecosystem lag | Check each against current docs in Phase 1; if the ESLint/Next toolchain doesn't support TS 7, pin to latest TS 5.x and tell you. |
| **Sample file licences** | Can't redistribute in repo | Record licence per file in `public/samples/LICENSES.md`; prefer permissively-licensed files; if unclear, link instead of bundling. |
| **web-ifc is MPL-2.0** | Licence obligations | Using it unmodified as a dependency is fine; will note it in the README. |
| **Placeholder thresholds mistaken for law** | Credibility in the demo | Every placeholder carries a visible "TODO verify" `clauseRef`; UI shows a "placeholder values, not legal advice" banner until you've filled them in. |

---

## 10. Questions for you (my defaults in bold; reply "go" to accept them all)

1. **Evaluator return type.** You specified `Violation[]`. To colour passing elements green and to report
   unevaluable elements, I need `RuleOutcome { checkedElementIds, violations, skipped }`. I'd also add
   `comparison` and `valueSource` to `Violation`. **Accept this small deviation?**
2. **Door "clear width".** IFC only reliably gives `OverallWidth`. **Check `OverallWidth` as a proxy, add an
   optional `clearWidthDeductionMm` param (default 0) and state the proxy in the message.** OK?
3. **Persist edited thresholds?** **Keep them in memory only (reset on reload), plus a "Reset to defaults" button**,
   unless you want `localStorage` persistence (it's per-browser only and easy to add later).
4. **Testing the browser pipeline.** I'll drive headless Chromium with Playwright from a scratch folder *outside*
   the repo (screenshots to verify rendering), so Playwright is **not** added as a project dependency.
   Parser integration tests run in Vitest/Node using web-ifc's Node build on the sample files. OK?
5. **Sample files.** I'll try buildingSMART and IfcOpenShell public repos (raw downloads work from here). If a licence
   is unclear I'll link rather than bundle and tell you.

When you approve (or amend), I'll begin Phase 1 with a short plan, and won't start Phase 2 until you say so.
