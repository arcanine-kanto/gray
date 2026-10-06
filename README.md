# BIM Code Compliance Checker

A browser-based tool that checks an **IFC building model** against a configurable set of
**Maharashtra building-code rules** (UDCPR 2020 as the primary standard, NBC 2016 for fire and
life-safety), highlights every violation **in red in a 3D viewer**, and explains each one
(measured value vs required value, rule, clause reference). Results can be exported as CSV / JSON.

> **Status: Phase 7 of 8**: load an IFC file (or the built-in non-compliant demo house) and the app checks five rules held as JSON data: door width,
> habitable-room area, ceiling height, stair riser and tread, and window-to-floor ratio. Each rule can be switched on or off and its thresholds edited, and the
> results, the red / green 3D highlighting and the explanations update at once. Results export as **CSV** or **JSON**. Large files load in a Web Worker with a
> progress bar and a working Cancel button. Deployment and the final documentation arrive in Phase 8.
> See [`docs/PLAN.md`](docs/PLAN.md) for the plan and the phase reports in `docs/` ([2](docs/PHASE-2-REPORT.md), [3](docs/PHASE-3-REPORT.md), [4](docs/PHASE-4-REPORT.md), [5](docs/PHASE-5-REPORT.md), [6](docs/PHASE-6-REPORT.md), [7](docs/PHASE-7-REPORT.md)).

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

## Sample models

`public/samples/` holds five IFC files from buildingSMART (CC BY 4.0), listed in the left panel. Sources,
attributions and licences: [`public/samples/LICENSES.md`](public/samples/LICENSES.md).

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

web-ifc is MPL-2.0. three.js and shadcn/ui are MIT. Sample IFC files (added in Phase 2) carry their own licences,
listed in `public/samples/LICENSES.md`.
