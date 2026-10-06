"""Generates the two hand-made IFC2X3 fixtures: the SAME small building described in millimetres and in feet."""
import sys

MM_PER_FT = 304.8

def build(unit):
    ft = unit == "feet"
    L = (lambda mm: round(mm / MM_PER_FT, 10)) if ft else (lambda mm: float(mm))          # lengths in file units
    A = (lambda mm2: round(mm2 / (MM_PER_FT ** 2), 10)) if ft else (lambda mm2: mm2 / 1e6)   # areas: sq ft, or sq m (file's area unit)
    n = [100]
    out = []
    def add(text):
        n[0] += 1
        out.append(f"#{n[0]}={text};")
        return f"#{n[0]}"
    f = lambda v: repr(float(v))
    gid = iter(f"0fixture{i:014d}" for i in range(1000))   # 22-char GlobalIds
    G = lambda: f"'{next(gid)}'"

    # units
    if ft:
        si_len = add("IFCSIUNIT(*,.LENGTHUNIT.,$,.METRE.)")
        dim1 = add("IFCDIMENSIONALEXPONENTS(1,0,0,0,0,0,0)")
        m1 = add(f"IFCMEASUREWITHUNIT(IFCLENGTHMEASURE(0.3048),{si_len})")
        length_unit = add(f"IFCCONVERSIONBASEDUNIT({dim1},.LENGTHUNIT.,'FOOT',{m1})")
        si_area = add("IFCSIUNIT(*,.AREAUNIT.,$,.SQUARE_METRE.)")
        dim2 = add("IFCDIMENSIONALEXPONENTS(2,0,0,0,0,0,0)")
        m2 = add(f"IFCMEASUREWITHUNIT(IFCAREAMEASURE(0.09290304),{si_area})")
        area_unit = add(f"IFCCONVERSIONBASEDUNIT({dim2},.AREAUNIT.,'SQUARE FOOT',{m2})")
    else:
        length_unit = add("IFCSIUNIT(*,.LENGTHUNIT.,.MILLI.,.METRE.)")
        area_unit = add("IFCSIUNIT(*,.AREAUNIT.,$,.SQUARE_METRE.)")
    units = add(f"IFCUNITASSIGNMENT(({length_unit},{area_unit}))")
    origin = add("IFCCARTESIANPOINT((0.,0.,0.))")
    world = add(f"IFCAXIS2PLACEMENT3D({origin},$,$)")
    ctx = add(f"IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.E-05,{world},$)")
    project = add(f"IFCPROJECT({G()},$,'Fixture project',$,$,$,$,({ctx}),{units})")
    root_pl = add(f"IFCLOCALPLACEMENT($,{world})")
    building = add(f"IFCBUILDING({G()},$,'Fixture building',$,$,{root_pl},$,$,.ELEMENT.,$,$,$)")
    storey = add(f"IFCBUILDINGSTOREY({G()},$,'Ground',$,$,{root_pl},$,$,.ELEMENT.,{f(L(150))})")

    def box(x, y, z, dx, dy, dz):
        """Placement + extruded box representation, dimensions in mm."""
        p = add(f"IFCCARTESIANPOINT(({f(L(x))},{f(L(y))},{f(L(z))}))")
        ax = add(f"IFCAXIS2PLACEMENT3D({p},$,$)")
        pl = add(f"IFCLOCALPLACEMENT({root_pl},{ax})")
        c = add(f"IFCCARTESIANPOINT(({f(L(dx) / 2)},{f(L(dy) / 2)}))")
        c2 = add(f"IFCAXIS2PLACEMENT2D({c},$)")
        prof = add(f"IFCRECTANGLEPROFILEDEF(.AREA.,$,{c2},{f(L(dx))},{f(L(dy))})")
        up = add("IFCDIRECTION((0.,0.,1.))")
        solid = add(f"IFCEXTRUDEDAREASOLID({prof},{world},{up},{f(L(dz))})")
        rep = add(f"IFCSHAPEREPRESENTATION({ctx},'Body','SweptSolid',({solid}))")
        shape = add(f"IFCPRODUCTDEFINITIONSHAPE($,$,({rep}))")
        return pl, shape

    # Space R1: 4000 x 3000 x 2700, quantities in the file's units (area 12 m^2)
    pl, sh = box(0, 0, 0, 4000, 3000, 2700)
    space = add(f"IFCSPACE({G()},$,'R1',$,$,{pl},{sh},'Bedroom',.ELEMENT.,.INTERNAL.,$)")
    q_area = add(f"IFCQUANTITYAREA('NetFloorArea',$,$,{f(A(12_000_000))})")
    q_height = add(f"IFCQUANTITYLENGTH('Height',$,$,{f(L(2700))})")
    qset = add(f"IFCELEMENTQUANTITY({G()},$,'Qto_SpaceBaseQuantities',$,$,({q_area},{q_height}))")
    add(f"IFCRELDEFINESBYPROPERTIES({G()},$,$,$,({space}),{qset})")

    # Door D1: declared 900 x 2100, but its mesh (frame included) is 1000 wide on purpose
    pl, sh = box(4000, 500, 0, 1000, 50, 2100)
    door = add(f"IFCDOOR({G()},$,'D1',$,$,{pl},{sh},$,{f(L(2100))},{f(L(900))})")
    ext = add("IFCPROPERTYSINGLEVALUE('IsExternal',$,IFCBOOLEAN(.T.),$)")
    pset = add(f"IFCPROPERTYSET({G()},$,'Pset_DoorCommon',$,({ext}))")
    add(f"IFCRELDEFINESBYPROPERTIES({G()},$,$,$,({door}),{pset})")

    # Window W1: declared 1200 x 1000 (so 1.2 m^2), linked to the space by a space boundary
    pl, sh = box(1000, 3000, 900, 1200, 200, 1000)
    window = add(f"IFCWINDOW({G()},$,'W1',$,$,{pl},{sh},$,{f(L(1000))},{f(L(1200))})")
    add(f"IFCRELSPACEBOUNDARY({G()},$,$,$,{space},{window},$,.PHYSICAL.,.INTERNAL.)")

    # Wall without any property set
    pl, sh = box(0, 3000, 0, 4000, 200, 2700)
    wall = add(f"IFCWALLSTANDARDCASE({G()},$,'Wall 1',$,$,{pl},{sh},$)")

    # Stair flight: 10 risers of 175 mm, 9 treads of 250 mm (total rise 1750)
    pl, sh = box(5000, 0, 0, 2250, 1000, 1750)
    flight = add(f"IFCSTAIRFLIGHT({G()},$,'Flight 1',$,$,{pl},{sh},$,10,9,{f(L(175))},{f(L(250))})")

    add(f"IFCRELAGGREGATES({G()},$,$,$,{project},({building}))")
    add(f"IFCRELAGGREGATES({G()},$,$,$,{building},({storey}))")
    add(f"IFCRELAGGREGATES({G()},$,$,$,{storey},({space}))")
    add(f"IFCRELCONTAINEDINSPATIALSTRUCTURE({G()},$,$,$,({door},{window},{wall},{flight}),{storey})")

    head = ("ISO-10303-21;\nHEADER;\nFILE_DESCRIPTION(('ViewDefinition [CoordinationView]'),'2;1');\n"
            f"FILE_NAME('building-{'feet' if ft else 'mm'}.ifc','2026-01-01T00:00:00',(''),(''),'hand-written test fixture','','');\n"
            "FILE_SCHEMA(('IFC2X3'));\nENDSEC;\nDATA;\n")
    return head + "\n".join(out) + "\nENDSEC;\nEND-ISO-10303-21;\n"

for unit, name in (("mm", "building-mm.ifc"), ("feet", "building-feet.ifc")):
    open(sys.argv[1] + "/" + name, "w").write(build(unit))
    print("wrote", name)
