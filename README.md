# BIM Code Compliance Checker

A browser-based tool that checks an **IFC building model** against a configurable set of
**Maharashtra building-code rules** (UDCPR 2020 as the primary standard, NBC 2016 for fire and
life-safety), highlights every violation **in red in a 3D viewer**, and explains each one
(measured value vs required value, rule, clause reference). Results can be exported as CSV / JSON.

> **Status: v1 complete (Phase 8 of 8), plus Phase 9 (plot rules for PMC / PCMC).** Load an IFC file (or try the built-in demo apartment) and the app checks eight rules held as JSON data:
> door width, habitable-room area, ceiling height, stair riser and tread, window-to-floor ratio, and, for the whole building, height, FSI and ground coverage.
> Violations are red in the 3D viewer, each one explained (measured vs required, rule, clause, where the number came from). Rules can be switched on or off and their
> thresholds edited live, and results export as CSV or JSON.
> Documentation: [`docs/RULES.md`](docs/RULES.md) (what each rule does), [`docs/DECISIONS.md`](docs/DECISIONS.md) (why it is built this way),
> [`docs/TODO-VERIFY.md`](docs/TODO-VERIFY.md) (placeholders to verify), [`docs/PLAN.md`](docs/PLAN.md) and the phase reports ([2](docs/PHASE-2-REPORT.md), [3](docs/PHASE-3-REPORT.md), [4](docs/PHASE-4-REPORT.md), [5](docs/PHASE-5-REPORT.md), [6](docs/PHASE-6-REPORT.md), [7](docs/PHASE-7-REPORT.md), [9](docs/PHASE-9-REPORT.md); Phase 9 plan: [`docs/PHASE-9-PLAN.md`](docs/PHASE-9-PLAN.md)).

> **Rule values are placeholders.** Thresholds and clause references in this project are *not*
> verified against the regulation text. Each is tracked in [`docs/TODO-VERIFY.md`](docs/TODO-VERIFY.md)
> and must be checked against the official UDCPR / NBC documents before the results are relied on.
> Greater Mumbai (DCPR 2034) is out of scope.

## Privacy by design

IFC files are parsed **entirely in your browser** (web-ifc compiled to WebAssembly). There is no
server-side IFC processing and no database, so a model never leaves your machine. This also avoids
Vercel's 4.5 MB request-body limit, which many IFC files exceed.

## Run it

Requires Node.js 20+ and [pnpm](https://pnpm.io) (`corepack enable` installs it with Node).

```bash
pnpm install
pnpm dev          # http://localhost:3000
```

| Command | What it does |
|---|---|
| `pnpm dev` | Development server (first copies `web-ifc.wasm` into `public/wasm/`) |
| `pnpm build && pnpm start` | Production build and server (always test this before deploying) |
| `pnpm typecheck` | TypeScript strict-mode check |
| `pnpm lint` | ESLint, including the architecture-boundary rules below |
| `pnpm test` | Vitest unit tests |

The WebAssembly engine is copied from `node_modules` to `public/wasm/web-ifc.wasm` by `scripts/copy-wasm.mjs`
(on install, and before `dev`/`build`). That folder is git-ignored. The IFC engine runs single-threaded, so no special
cross-origin HTTP headers are required.

## Using it

1. **Model**: choose an `.ifc` file (up to 250 MB), drop one on the panel, or click the demo apartment. A progress bar shows the stages and **Cancel** stops loading at once.
2. **Project details**: plot area, permissible FSI, and optionally an extra height limit (e.g. an airport NOC) and the building height. All optional: the plot rules say which field they need. Not remembered between visits.
3. **Rules**: switch rules on or off, open one to edit its thresholds (areas in m², ratios in %). Results, colours and counts update immediately.
4. **Results**: the 3D view shows the building in the model's own colours with only the flaws in **red**. Each flaw has a **numbered pin**, and the same number is beside its row in the table.
   Elements are described by what they are and where ("Door 762 × 2032 mm · Level 1 · near A101 Foyer"), not by the long exporter names, which stay as fine print. Click a pin or a row to see the measured value, the required value, the rule, the code reference and where the number came from. A pin drawn dashed is hidden inside the building:
   click its row (the view lowers the **Cut height** to reveal it) or drag the **Cut height** slider yourself to slice off the roof and upper floors. **Pass / fail** colours everything green or red instead.
   Plot-rule results (height, FSI, coverage) are about the **Whole building**: listed first, with no pin. *Building data* shows the building figures they use (height, floor area per storey, achieved FSI).
   Elements that could not be checked, and why, are listed separately. **Export CSV / Export JSON** save the same results (the JSON includes the Project details).

The demo is a real two-storey apartment (the buildingSMART Duplex). With the placeholder rules it shows 6 violations: four 762 mm doors and two stair flights. Its estimated height (6.6 m) passes the placeholder limit;
FSI and coverage need Project details: with a plot area of 250 m² and a permissible FSI of 1.1, about 299 m² built up gives FSI 1.20 and the 181 m² ground floor covers 72%, so both are flagged.

## Deploy to Vercel

Everything is client-side, so this is a plain Next.js project with no environment variables, no server routes and no database.

1. Push the repository to GitHub and import it at <https://vercel.com/new>. Framework preset: **Next.js**. Leave the build and install commands as detected (`pnpm install`, `pnpm build`).
2. Deploy. `web-ifc.wasm` is copied into `public/wasm/` by the `postinstall` script, so it is part of the build output.
3. After the first deployment, open it and check, in the browser's network tab, that `/wasm/web-ifc.wasm` is **200** with `content-type: application/wasm`, then click the demo apartment.

What has been verified without Vercel: a clean clone with `pnpm install --frozen-lockfile && pnpm build` succeeds, the WASM file is copied, the worker chunk is emitted, and `next start` serves the WASM as `application/wasm`.
**What has not been verified:** the deployment itself on Vercel (it needs your Vercel account).

## Limitations

- **Placeholder rule values** (see above): the results demonstrate the method, not legal compliance.
- **Eight rules only.** Setbacks (needs a plot boundary), parking, NOC checklists, corridor width, exit travel distance and natural-language rule creation are not built.
- **Plot figures are estimates.** Height includes parapets; floor area is gross (walls, shafts, balconies) with no UDCPR exclusions. Both err towards flagging, and messages say so.
- **Data-dependent.** A rule can only check what the IFC contains. Missing values are reported as "could not check", and estimates from geometry are labelled as such (they can overstate door widths, stair risers and window areas).
- **Performance:** the page stays responsive on large files, but a 43 MB model still needs about 10 s to load; the parse step shows no sub-progress. Measured only on synthetic large files and software rendering ([`docs/PHASE-7-REPORT.md`](docs/PHASE-7-REPORT.md)).
- Room classification (habitable or not) is by room name, using editable keyword lists.
- One file at a time (if several are dropped, only the first is used).

## Demo model

`public/samples/` holds one IFC file, the buildingSMART **Duplex apartment** (CC BY 4.0), offered in the left panel. Source and licence: [`public/samples/LICENSES.md`](public/samples/LICENSES.md).
Four more third-party files are used only by the tests and are not shipped: [`src/lib/ifc/__fixtures__/third-party/LICENSES.md`](src/lib/ifc/__fixtures__/third-party/LICENSES.md).

## Tech stack

Next.js (App Router) · TypeScript (strict) · Tailwind CSS 4 · shadcn/ui · three.js · web-ifc (WASM) · Vitest · Vercel.

## Architecture in one minute

```
IFC file ─► parser (src/lib/ifc) ─► normalized model (src/lib/domain, all in mm)
                                          │
                       rules (src/lib/rules): pure functions + JSON config
                                          │
                     violations ─► 3D viewer (src/components/viewer), results table, export
```

- **Parser layer** (`src/lib/ifc/`): the only code that touches web-ifc. Converts units once, to millimetres.
- **Rule engine** (`src/lib/rules/`): operates only on the normalized model, so rules are unit-testable with mock data. A rule is *data* (id, threshold, clause, severity) plus a small evaluator.
- **Viewer** (`src/components/viewer/`): three.js, client-only.

These boundaries are enforced by lint: `pnpm lint` fails if `rules/`, `domain/` or `export/` import
`web-ifc`, `three` or `react`, or if anything in `components/` or `app/` imports `web-ifc`.

## UI components

UI is built with [shadcn/ui](https://ui.shadcn.com) (New York style, neutral theme). The component source
lives in `src/components/ui/` and `components.json` is configured, so more can be added with
`pnpm dlx shadcn@latest add <component>`.

## Research background

The design follows recent work on automated code compliance checking (ACC). Items marked *(verify)*
have not been confirmed against the publisher's page.

1. Framework for automated building code compliance checking to improve transparency, trust, validation, and design interpretation. Elsevier. <https://www.sciencedirect.com/science/article/pii/S0926580525006387>
2. Yang, F. and Zhang, J. Prompt-based automation of building code information transformation for compliance checking. *Automation in Construction*, 168 (2024), 105817. <https://doi.org/10.1016/j.autcon.2024.105817> *(verify DOI)*
3. A vision for automated building code compliance checking by unifying hybrid knowledge graphs and large language models. Design Modelling Symposium Berlin, Springer, 2024, pp. 445-457. *(verify; no link)*
4. Requirements of Machine Learning and Semantic Enrichment for BIM-Based Automated Code Compliance Checking: A Focus Group Study. *Lecture Notes in Civil Engineering*, Springer, 2024. *(verify; no link)*
5. Mendonça and Ferreira (2024). Use case for Automated Code Compliance Checking of Accessibility Rules in BIM models using the IDS standard. <https://itc.scix.net/pdfs/w78-2024-paper_21.pdf>
6. Zhang, J. (2023). How Can ChatGPT Help in Automated Building Code Compliance Checking? ISARC 2023. <https://par.nsf.gov/biblio/10518750>
7. Zhang, Y. (2025). Large Language Model-Driven Code Compliance Checking in Building Information Modeling. *Electronics* (MDPI). <https://doi.org/10.3390/electronics14112146>
8. Alnuzha et al. (2025). The Role of Machine Learning in Automated Code Compliance Checking. *ITcon*. <https://www.itcon.org/papers/2025_02-ITcon-Alnuzha.pdf>

How they inform the design (the per-decision detail goes in `docs/DECISIONS.md`, Phase 8):
rules-as-data and explainable, traceable violations (see [1], [5]); honest handling of missing or
incomplete model data (see [4]); and the optional natural-language-to-rule stretch feature (see [2], [6], [7]).

## Licences

web-ifc is MPL-2.0. three.js and shadcn/ui are MIT. The demo IFC file and the test-only IFC files carry their own licences,
listed in `public/samples/LICENSES.md` and `src/lib/ifc/__fixtures__/third-party/LICENSES.md`.
