# IFC test fixtures

Hand-written by the project (no third-party licence). Both describe the same single box placed at
x 0..2000, y 5000..6000, z 7000..10000 (profile 2000 x 1000, extruded 3000, origin (0, 5000, 7000)):

- `box-mm.ifc`: length unit declared as millimetres. Geometry numbers are therefore millimetres.
- `box-feet.ifc`: same numbers but the length unit is declared as FOOT, so the box is 2000 ft wide.

They pin down the unit conversion and the axis mapping in `load-ifc.test.ts`.
