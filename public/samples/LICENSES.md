# Sample IFC file: source and licence

The one bundled demo model is published under the **Creative Commons Attribution 4.0 International** licence
(<https://creativecommons.org/licenses/by/4.0/>). It is included **unmodified**.

| File | Description | Attribution | Source |
|---|---|---|---|
| `duplex-apartment-ifc2x3.ifc` | Two-storey duplex apartment, IFC2x3 (`Duplex_A_20110907.ifc`) | BSI (2020) "Duplex Apartment Test Files", buildingSMART International. The files were originally provided under Creative Commons. | <https://github.com/buildingsmart-community/Community-Sample-Test-Files> (folder `IFC 2.3.0.1 (IFC 2x3)/Duplex Apartment`) |

Other third-party files used only by the tests (not shipped): `src/lib/ifc/__fixtures__/third-party/LICENSES.md`.
Some community files (e.g. the Schependomlaan dataset) are only licensed "for scientific and academic purposes", so they are not redistributed at all; their results are reported in `docs/PHASE-2-REPORT.md`.

## Articuno all-rules house

`all-rules-house.ifc` is original synthetic data created for Articuno. The generator is
`scripts/generate-all-rules-ifc.py` and requires only Python 3. The house, plot, limits entered
for the demo and survey difference are fictional. The file uses IFC4 with millimetre lengths
and square-metre areas.
