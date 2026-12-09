# BIM Code Compliance Checker

A browser-based tool that screens IFC building models against selected Maharashtra UDCPR clauses.
It shows findings in the 3D viewer with measured values, limits, clause references and measurement sources.
Results export to CSV or JSON.

The current UDCPR checks cover kitchen height, bathroom and WC height and dimensions, building plinth height,
and riser count for applicable exit stair flights. The source is the Maharashtra Urban Development Department's
UDCPR 2020 compilation updated **30 January 2025**. Confirm that the edition and clause apply to the project,
including local provisions and later amendments. Greater Mumbai uses a separate code.

The original eight configurable checks remain available under **Optional checks with placeholder limits**.
See the [rule and measurement guide](docs/RULES.md), the [remaining verification items](docs/TODO-VERIFY.md),
and the [architecture decisions](docs/DECISIONS.md).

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
2. **Project details** — for the plinth check, select surrounding ground or high flood level as applicable and enter the surveyed difference in metres. Optional FSI, coverage and building-height inputs are available below.
3. **Rules** — enable the exit stair check only when every exported stair flight is in scope. Export IFC spaces with meaningful names and dimensions. Use clear labels such as `Independent Bath`, `WC`, or `Bath + WC` so the size check can select the correct limit. Edit the placeholder limits only when you want a custom screen.
4. **Results**: the 3D view shows the building in the model's own colours with only the flaws in **red**. Each flaw has a **numbered pin**, and the same number is beside its row in the table.
   Elements are described by what they are and where ("Door 762 × 2032 mm · Level 1 · near A101 Foyer"), not by the long exporter names, which stay as fine print. Click a pin or a row to see the measured value, the required value, the rule, the code reference and where the number came from. A pin drawn dashed is hidden inside the building:
   click its row (the view lowers the **Cut height** to reveal it) or drag the **Cut height** slider yourself to slice off the roof and upper floors. **Pass / fail** colours everything green or red instead.
   Plot-rule results (height, FSI, coverage) are about the **Whole building**: listed first, with no pin. *Building data* shows the building figures they use (height, floor area per storey, achieved FSI).
   Elements that could not be checked, and why, are listed separately. **Export CSV / Export JSON** save the same results (the JSON includes the Project details).

In the buildingSMART Duplex demo, choose **Surrounding ground** and enter **0.25 m** to see a plinth finding
against the **0.30 m** minimum. Change the input to **0.30 m** to clear that finding. The demo's generic bathroom
names and room volumes also illustrate where an IFC export needs more detail.

## All-rules demo

Choose **All-rules house** to load a synthetic two-storey IFC4 house and evaluate all 13 checks.
The demo loads a 170 m² plot, permissible FSI of 1.00, a project height limit of 6.10 m and a
plinth measurement of 0.25 m above surrounding ground. The eight optional placeholder checks
are enabled for this demo. Loading a different model starts a new review.

Use **Find** to locate a room or element by name, type, storey or IFC ID. **3D**, **Top** and
**Front** reframe the building. The **Section cut** slider opens the building at a measured
height above the model base. Turn on **Room volumes** to select individual spaces and use **Pins** to
show or hide numbered findings. A selected element shows its measurements in the viewport,
with **Review details** opening its full record. Use **Expand view** to give the model the
full workspace.

| Check | Deliberate example in the house |
|---|---|
| Kitchen height | Ground kitchen is 2.60 m against 2.75 m |
| Bathroom and WC height | Combined room is 2.05 m against 2.10 m |
| Bathroom and WC dimensions | Combined room is 0.95 m wide and 1.3775 m² against 1.00 m and 1.50 m² |
| Building plinth | 0.25 m above surrounding ground against 0.30 m |
| Exit stair risers | 16 risers against a maximum of 15 |
| Door width | Bedroom door is 750 mm against the 800 mm placeholder |
| Habitable room area | Ground bedroom is 7.8 m² against the 9 m² placeholder |
| Minimum ceiling height | Ground bedroom is 2.35 m against the 2.40 m placeholder |
| Stair riser and tread | 200 mm riser and 240 mm tread against 190 mm maximum and 250 mm minimum placeholders |
| Window-to-floor ratio | Ground bedroom is about 8.2% against the 10% placeholder |
| Building height | Model estimate of 6.35 m against the 6.10 m scenario limit |
| FSI | About 1.10 against the entered 1.00 |
| Ground coverage | About 56.5% against the 50% placeholder |

The sample produces 18 findings and zero skipped checks at the original settings. It also
contains spaces within the relevant limits, including the upstairs kitchen and the independent WC.
To open the standalone IFC without the demo setup, enter the plinth measurement manually and
enable the optional rules. [Download the IFC](public/samples/all-rules-house.ifc).

## Walk through a review

1. Load **Duplex apartment**. Open **Rooms** and assign both unresolved `Bathroom 1` spaces in one step if they share the same use. Use **Locate** to confirm a room in the viewer before assigning it.
2. In **Project details**, select **Surrounding ground** and enter **0.25 m**. The **Review** queue shows the plinth under **Fix**, the estimated kitchen findings under **Verify on drawing**, and unfinished checks under **Missing input**.
3. Add reviewer details and notes in **Review**. **Print review** opens the browser print dialog, where you can choose **Save as PDF**. The sheet includes measurements, clauses, model coverage, and room assignments even when the on-screen queue is filtered.
4. **Save review** downloads a project file with the assignments, settings, and notes. Keep it with the original IFC. Use **Open saved review** to resume and select the matching IFC when prompted. Saved reviews match the original IFC by content, so renamed copies work. Save before switching models.

The saved review contains project metadata and a fingerprint of the IFC. Keep it alongside the IFC, since the project file does not embed model geometry. Opening and saving reviews requires HTTPS or localhost for the browser’s file verification.

For a pilot, use an IFC you have permission to use. Compare the app with a reviewer’s independent checks on dimensioned plans and sections, including the room-use classification. Record agreement, incorrect flags, unresolved checks, and time to a handoff.

## Deploy to Vercel

Everything is client-side, so this is a plain Next.js project with no environment variables, no server routes and no database.

1. Push the repository to GitHub and import it at <https://vercel.com/new>. Framework preset: **Next.js**. Leave the build and install commands as detected (`pnpm install`, `pnpm build`).
2. Deploy. `web-ifc.wasm` is copied into `public/wasm/` by the `postinstall` script, so it is part of the build output.
3. After the first deployment, open it and check, in the browser's network tab, that `/wasm/web-ifc.wasm` is **200** with `content-type: application/wasm`, then click the demo apartment.

What has been verified without Vercel: a clean clone with `pnpm install --frozen-lockfile && pnpm build` succeeds, the WASM file is copied, the worker chunk is emitted, and `next start` serves the WASM as `application/wasm`.
**What has not been verified:** the deployment itself on Vercel (it needs your Vercel account).

## Limitations

- **Limited clause coverage.** This is a screening tool. Surveyed inputs, IFC measurement basis, and project-specific applicability require review.
- Setbacks (needs a plot boundary), parking, NOC checklists, corridor width, exit travel distance and natural-language rule creation are not built.
- **Plot figures are estimates.** Height includes parapets; floor area is gross (walls, shafts, balconies) with no UDCPR exclusions. Both err towards flagging, and messages say so.
- **Data-dependent.** A rule can only check what the IFC contains. Missing values are reported as "could not check", and estimates from geometry are labelled as such (they can overstate door widths, stair risers and window areas).
- **Performance:** the page stays responsive on large files, but a 43 MB model still needs about 10 s to load; the parse step shows no sub-progress. Measured only on synthetic large files and software rendering ([`docs/PHASE-7-REPORT.md`](docs/PHASE-7-REPORT.md)).
- Room classification uses IFC space labels. Generic bathroom labels are insufficient to choose a size threshold.
- One file at a time (if several are dropped, only the first is used).

## Demo model

`public/samples/` holds the synthetic **All-rules house** and the buildingSMART **Duplex apartment** (CC BY 4.0). Source and licence: [`public/samples/LICENSES.md`](public/samples/LICENSES.md).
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
