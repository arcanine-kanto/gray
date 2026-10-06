#!/usr/bin/env python3
"""
Generates a large SYNTHETIC IFC2X3 file for performance testing (not a realistic building: a grid of identical rooms).

Per "unit" it writes: 1 room (IfcSpace with a quantity set), 4 walls (each with a property set), 1 door (with a property set),
1 window and a space boundary linking the window to the room. Every element has its own extruded-box geometry.

    python3 scripts/generate-synthetic-ifc.py --units 1000 --out /tmp/synthetic-1000.ifc

Roughly 7 KB and 7 elements per unit: 1000 units ~ 7 MB, 5000 ~ 35 MB, 8000 ~ 56 MB.
The output is never committed (it is large); the script is, so the measurements in docs/PHASE-7-REPORT.md can be reproduced.
"""
import argparse

parser = argparse.ArgumentParser()
parser.add_argument("--units", type=int, default=1000)
parser.add_argument("--out", required=True)
args = parser.parse_args()

lines = []
counter = [0]
gid_counter = [0]


def add(text):
    counter[0] += 1
    lines.append(f"#{counter[0]}={text};")
    return f"#{counter[0]}"


def gid():
    gid_counter[0] += 1
    return f"'{gid_counter[0]:022d}'"


unit_len = add("IFCSIUNIT(*,.LENGTHUNIT.,.MILLI.,.METRE.)")
unit_area = add("IFCSIUNIT(*,.AREAUNIT.,$,.SQUARE_METRE.)")
units = add(f"IFCUNITASSIGNMENT(({unit_len},{unit_area}))")
origin = add("IFCCARTESIANPOINT((0.,0.,0.))")
world = add(f"IFCAXIS2PLACEMENT3D({origin},$,$)")
ctx = add(f"IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.E-05,{world},$)")
project = add(f"IFCPROJECT({gid()},$,'Synthetic',$,$,$,$,({ctx}),{units})")
root = add(f"IFCLOCALPLACEMENT($,{world})")
building = add(f"IFCBUILDING({gid()},$,'Synthetic building',$,$,{root},$,$,.ELEMENT.,$,$,$)")
up = add("IFCDIRECTION((0.,0.,1.))")


def box(x, y, z, dx, dy, dz):
    p = add(f"IFCCARTESIANPOINT(({x:.1f},{y:.1f},{z:.1f}))")
    ax = add(f"IFCAXIS2PLACEMENT3D({p},$,$)")
    pl = add(f"IFCLOCALPLACEMENT({root},{ax})")
    c = add(f"IFCCARTESIANPOINT(({dx / 2:.1f},{dy / 2:.1f}))")
    c2 = add(f"IFCAXIS2PLACEMENT2D({c},$)")
    prof = add(f"IFCRECTANGLEPROFILEDEF(.AREA.,$,{c2},{dx:.1f},{dy:.1f})")
    solid = add(f"IFCEXTRUDEDAREASOLID({prof},{world},{up},{dz:.1f})")
    rep = add(f"IFCSHAPEREPRESENTATION({ctx},'Body','SweptSolid',({solid}))")
    shape = add(f"IFCPRODUCTDEFINITIONSHAPE($,$,({rep}))")
    return pl, shape


def pset(element, name, prop, value):
    p = add(f"IFCPROPERTYSINGLEVALUE('{prop}',$,{value},$)")
    s = add(f"IFCPROPERTYSET({gid()},$,'{name}',$,({p}))")
    add(f"IFCRELDEFINESBYPROPERTIES({gid()},$,$,$,({element}),{s})")


UNITS_PER_STOREY = 100
n_storeys = (args.units + UNITS_PER_STOREY - 1) // UNITS_PER_STOREY
storeys = []
for s in range(n_storeys):
    storeys.append(add(f"IFCBUILDINGSTOREY({gid()},$,'Level {s}',$,$,{root},$,$,.ELEMENT.,{s * 3000.0:.1f})"))
contents = [[] for _ in storeys]
space_in_storey = [[] for _ in storeys]

for i in range(args.units):
    s = i // UNITS_PER_STOREY
    k = i % UNITS_PER_STOREY
    x0 = (k % 10) * 6000.0
    y0 = (k // 10) * 6000.0
    z0 = s * 3000.0
    # room
    pl, sh = box(x0 + 100, y0 + 100, z0, 5000, 5000, 2700)
    space = add(f"IFCSPACE({gid()},$,'Bedroom {i}',$,$,{pl},{sh},'Bedroom',.ELEMENT.,.INTERNAL.,$)")
    qa = add("IFCQUANTITYAREA('NetFloorArea',$,$,25.0)")
    qh = add("IFCQUANTITYLENGTH('Height',$,$,2700.0)")
    qs = add(f"IFCELEMENTQUANTITY({gid()},$,'Qto_SpaceBaseQuantities',$,$,({qa},{qh}))")
    add(f"IFCRELDEFINESBYPROPERTIES({gid()},$,$,$,({space}),{qs})")
    space_in_storey[s].append(space)
    # walls
    for (wx, wy, dx, dy) in [(x0, y0, 5200, 100), (x0, y0 + 5100, 5200, 100), (x0, y0, 100, 5200), (x0 + 5100, y0, 100, 5200)]:
        pl, sh = box(wx, wy, z0, dx, dy, 2700)
        wall = add(f"IFCWALLSTANDARDCASE({gid()},$,'Wall',$,$,{pl},{sh},$)")
        pset(wall, "Pset_WallCommon", "IsExternal", "IFCBOOLEAN(.T.)")
        contents[s].append(wall)
    # door
    pl, sh = box(x0 + 1000, y0, z0, 900, 100, 2100)
    door = add(f"IFCDOOR({gid()},$,'Door',$,$,{pl},{sh},$,2100.,900.)")
    pset(door, "Pset_DoorCommon", "IsExternal", "IFCBOOLEAN(.F.)")
    contents[s].append(door)
    # window + boundary
    pl, sh = box(x0 + 3000, y0 + 5100, z0 + 900, 1200, 100, 1200)
    window = add(f"IFCWINDOW({gid()},$,'Window',$,$,{pl},{sh},$,1200.,1200.)")
    contents[s].append(window)
    add(f"IFCRELSPACEBOUNDARY({gid()},$,$,$,{space},{window},$,.PHYSICAL.,.INTERNAL.)")

add(f"IFCRELAGGREGATES({gid()},$,$,$,{project},({building}))")
add(f"IFCRELAGGREGATES({gid()},$,$,$,{building},({','.join(storeys)}))")
for s, storey in enumerate(storeys):
    add(f"IFCRELAGGREGATES({gid()},$,$,$,{storey},({','.join(space_in_storey[s])}))")
    add(f"IFCRELCONTAINEDINSPATIALSTRUCTURE({gid()},$,$,$,({','.join(contents[s])}),{storey})")

with open(args.out, "w") as f:
    f.write("ISO-10303-21;\nHEADER;\nFILE_DESCRIPTION(('ViewDefinition [CoordinationView]'),'2;1');\n")
    f.write("FILE_NAME('synthetic.ifc','2026-01-01T00:00:00',(''),(''),'synthetic generator','','');\nFILE_SCHEMA(('IFC2X3'));\nENDSEC;\nDATA;\n")
    f.write("\n".join(lines))
    f.write("\nENDSEC;\nEND-ISO-10303-21;\n")
print(f"wrote {args.out}: {args.units} units, {counter[0]} entities")
