"""Write the synthetic Articuno house. Uses only the Python standard library."""
from pathlib import Path
from uuid import NAMESPACE_URL, uuid5


class IfcFile:
    def __init__(self):
        self.entities = []
        self.guid_index = 0
        self.world = self.axis((0, 0, 0))
        self.context = self.add(f"IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.E-05,{self.world},$)")
        self.up = self.add("IFCDIRECTION((0.,0.,1.))")

    def add(self, entity):
        ref = f"#{len(self.entities) + 1}"
        self.entities.append(f"{ref}={entity};")
        return ref

    def guid(self):
        self.guid_index += 1
        value = uuid5(NAMESPACE_URL, f"articuno/all-rules-house/{self.guid_index}").int
        alphabet = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz_$"
        return "'" + "".join(alphabet[(value >> (6 * index)) & 63] for index in reversed(range(22))) + "'"

    @staticmethod
    def point(values):
        return "(" + ",".join(str(float(value)) for value in values) + ")"

    def axis(self, position):
        point = self.add(f"IFCCARTESIANPOINT({self.point(position)})")
        return self.add(f"IFCAXIS2PLACEMENT3D({point},$,$)")

    def placement(self, position):
        return self.add(f"IFCLOCALPLACEMENT($,{self.axis(position)})")

    def style(self, name, rgb, transparency=0):
        colour = self.add(f"IFCCOLOURRGB($,{','.join(map(str, rgb))})")
        shading = self.add(f"IFCSURFACESTYLESHADING({colour},{float(transparency)})")
        return self.add(f"IFCSURFACESTYLE('{name}',.BOTH.,({shading}))")

    def solid(self, box, style=None):
        x, y, z, width, depth, height = box
        centre = self.add(f"IFCCARTESIANPOINT({self.point((width / 2, depth / 2))})")
        axis = self.add(f"IFCAXIS2PLACEMENT2D({centre},$)")
        profile = self.add(f"IFCRECTANGLEPROFILEDEF(.AREA.,$,{axis},{float(width)},{float(depth)})")
        solid = self.add(f"IFCEXTRUDEDAREASOLID({profile},{self.axis((x, y, z))},{self.up},{float(height)})")
        if style:
            self.add(f"IFCSTYLEDITEM({solid},({style}),$)")
        return solid

    def product(self, kind, name, position, boxes, attributes, style=None):
        solids = ",".join(self.solid(box, style) for box in boxes)
        rep = self.add(f"IFCSHAPEREPRESENTATION({self.context},'Body','SweptSolid',({solids}))")
        shape = self.add(f"IFCPRODUCTDEFINITIONSHAPE($,$,({rep}))")
        return self.add(f"{kind}({self.guid()},$,'{name}',$,$,{self.placement(position)},{shape},{attributes})")

    def box_product(self, kind, name, box, attributes, style=None):
        x, y, z, width, depth, height = box
        return self.product(kind, name, (x, y, z), [(0, 0, 0, width, depth, height)], attributes, style)

    def aggregates(self, parent, children):
        self.add(f"IFCRELAGGREGATES({self.guid()},$,$,$,{parent},({','.join(children)}))")

    def contain(self, parent, children):
        self.add(f"IFCRELCONTAINEDINSPATIALSTRUCTURE({self.guid()},$,$,$,({','.join(children)}),{parent})")

    def properties(self, element, definition):
        self.add(f"IFCRELDEFINESBYPROPERTIES({self.guid()},$,$,$,({element}),{definition})")

    def write(self, path):
        header = """ISO-10303-21;
HEADER;
FILE_DESCRIPTION(('ViewDefinition [DesignTransferView]'),'2;1');
FILE_NAME('all-rules-house.ifc','2026-12-09T00:00:00',('Articuno'),('Articuno'),'','Articuno sample generator','');
FILE_SCHEMA(('IFC4'));
ENDSEC;
DATA;
"""
        path.write_text(header + "\n".join(self.entities) + "\nENDSEC;\nEND-ISO-10303-21;\n", encoding="ascii")


def build(path):
    model = IfcFile()
    add, guid = model.add, model.guid
    length = add("IFCSIUNIT(*,.LENGTHUNIT.,.MILLI.,.METRE.)")
    area = add("IFCSIUNIT(*,.AREAUNIT.,$,.SQUARE_METRE.)")
    units = add(f"IFCUNITASSIGNMENT(({length},{area}))")
    project = add(f"IFCPROJECT({guid()},$,'Articuno all-rules house',$,$,$,$,({model.context}),{units})")
    site = add(f"IFCSITE({guid()},$,'Fictional residential plot',$,$,{model.placement((0, 0, 0))},$,$,.ELEMENT.,$,$,$,$,$)")
    building = add(f"IFCBUILDING({guid()},$,'Courtyard House',$,$,{model.placement((0, 0, 0))},$,$,.ELEMENT.,$,$,$)")
    model.aggregates(project, [site])
    model.aggregates(site, [building])

    site_properties = [
        add("IFCPROPERTYSINGLEVALUE('TotalArea',$,IFCAREAMEASURE(170.),$)"),
        add("IFCPROPERTYSINGLEVALUE('FloorAreaRatio',$,IFCREAL(1.),$)"),
        add("IFCPROPERTYSINGLEVALUE('BuildingHeightLimit',$,IFCLENGTHMEASURE(6100.),$)"),
    ]
    site_pset = add(f"IFCPROPERTYSET({guid()},$,'Pset_SiteCommon',$,({','.join(site_properties)}))")
    model.properties(site, site_pset)

    stucco = model.style("Warm stucco", (0.86, 0.8, 0.7))
    partition = model.style("Interior plaster", (0.92, 0.92, 0.89))
    concrete = model.style("Concrete", (0.58, 0.65, 0.69))
    metal = model.style("Charcoal metal", (0.31, 0.38, 0.42))
    cedar = model.style("Cedar", (0.54, 0.32, 0.18))
    glass = model.style("Glazing", (0.27, 0.65, 0.76), 0.3)
    garden = model.style("Ground", (0.63, 0.72, 0.52))
    plot = model.box_product("IFCGEOGRAPHICELEMENT", "Plot ground at -250 mm",
                             (-2000, -1000, -330, 17000, 10000, 80), "$,.TERRAIN.", garden)
    model.contain(site, [plot])

    storeys = []
    for name, z in [("Ground floor", 0), ("First floor", 3200)]:
        storey = add(f"IFCBUILDINGSTOREY({guid()},$,'{name}',$,$,{model.placement((0, 0, z))},$,$,.ELEMENT.,{float(z)})")
        storeys.append(storey)
    model.aggregates(building, storeys)

    def room(id, name, box):
        x, y, z, width, depth, height = box
        space = model.box_product("IFCSPACE", id, box, f"'{name}',.ELEMENT.,.INTERNAL.,$")
        quantities = [
            add(f"IFCQUANTITYAREA('NetFloorArea',$,$,{width * depth / 1_000_000},$)"),
            add(f"IFCQUANTITYLENGTH('FinishCeilingHeight',$,$,{float(height)},$)"),
        ]
        qset = add(f"IFCELEMENTQUANTITY({guid()},$,'Qto_SpaceBaseQuantities',$,$,({','.join(quantities)}))")
        model.properties(space, qset)
        return space

    def wall(name, box, style=stucco):
        return model.box_product("IFCWALL", name, box, "$,.STANDARD.", style)

    def floor(name, box, slab_type="FLOOR"):
        return model.box_product("IFCSLAB", name, box, f"$,.{slab_type}.", concrete)

    def fill(host, name, box, width, height, *, space=None, window=False):
        opening = model.box_product("IFCOPENINGELEMENT", f"{name} opening", box, "$,.OPENING.")
        add(f"IFCRELVOIDSELEMENT({guid()},$,$,$,{host},{opening})")
        if space or window:
            item = model.box_product("IFCWINDOW", name, box,
                                     f"$,{float(height)},{float(width)},.WINDOW.,.SINGLE_PANEL.,$", glass)
            if space:
                add(f"IFCRELSPACEBOUNDARY({guid()},$,$,$,{space},{item},$,.PHYSICAL.,.EXTERNAL.)")
        else:
            item = model.box_product("IFCDOOR", name, box,
                                     f"$,{float(height)},{float(width)},.DOOR.,.SINGLE_SWING_LEFT.,$", cedar)
        add(f"IFCRELFILLSELEMENT({guid()},$,$,$,{opening},{item})")
        return item

    for level, z in enumerate((0, 3200)):
        south = wall("South facade", (0, 0, z, 12000, 200, 2950))
        north = wall("North facade", (0, 7800, z, 12000, 200, 2950))
        west = wall("West facade", (0, 200, z, 200, 7600, 2950))
        east = wall("East facade", (11800, 200, z, 200, 7600, 2950))
        elements = [
            south, north, west, east,
            fill(east, "Stairwell glazing", (11800, 2750, z + 1000, 200, 1500, 1250),
                 1500, 1250, window=True),
            model.box_product("IFCBUILDINGELEMENTPROXY", "Stairwell sunshade",
                              (11800, 2600, z + 2250, 500, 1800, 100), "$,.NOTDEFINED.", metal),
        ]
        if level == 0:
            living = room("G01", "Living room", (200, 200, z, 5000, 3600, 2850))
            bedroom = room("G02", "Bedroom", (200, 5200, z, 3000, 2600, 2350))
            kitchen = room("G03", "Kitchen", (5400, 200, z, 2700, 2400, 2600))
            bath = room("G04", "Bath + WC", (3400, 6000, z, 950, 1450, 2050))
            wc = room("G05", "Independent WC", (4550, 6000, z, 900, 950, 2250))
            spaces = [living, bedroom, kitchen, bath, wc]
            elements.extend([
                floor("Ground slab", (0, 0, -200, 12000, 8000, 200)),
                fill(south, "Living picture window", (1600, 0, 850, 2200, 200, 1200), 2200, 1200, space=living),
                fill(west, "Small bedroom window", (0, 5950, 1050, 200, 850, 750), 850, 750, space=bedroom),
                fill(south, "Kitchen window", (6000, 0, 1000, 1500, 200, 1050), 1500, 1050, space=kitchen),
                fill(south, "Main entrance", (9400, 0, 0, 950, 200, 2150), 950, 2150),
                model.box_product("IFCBUILDINGELEMENTPROXY", "Entrance canopy",
                                  (9150, -850, 2250, 1500, 1050, 125), "$,.NOTDEFINED.", metal),
                wall("Living east partition", (5200, 200, z, 200, 3600, 2850), partition),
                wall("Kitchen east partition", (8100, 200, z, 200, 2400, 2600), partition),
                wall("Bedroom east partition", (3200, 5200, z, 200, 2600, 2350), partition),
            ])
            for name, x, y, width, door_width, height in [
                ("Bedroom", 200, 5000, 3200, 750, 2350),
                ("Kitchen", 5400, 2600, 2700, 900, 2600),
                ("Bath and WC", 3400, 5800, 1150, 820, 2050),
                ("Independent WC", 4550, 5800, 1100, 820, 2250),
            ]:
                host = wall(f"{name} entry partition", (x, y, z, width, 200, height), partition)
                elements.extend([host, fill(host, f"{name} door", (x + 85, y, z, door_width, 200, 2000), door_width, 2000)])
            elements.extend([
                wall("Bath east partition", (4350, 6000, z, 200, 1650, 2050), partition),
                wall("WC east partition", (5450, 6000, z, 200, 1150, 2250), partition),
                wall("Bath north partition", (3400, 7450, z, 1150, 200, 2050), partition),
                wall("WC north partition", (4550, 6950, z, 900, 200, 2250), partition),
            ])
            steps = [(index * 240, 0, 0, 240, 1200, (index + 1) * 200) for index in range(15)]
            elements.append(model.product("IFCSTAIRFLIGHT", "Main exit flight", (7800, 2900, z),
                                          steps, "$,16,15,200.,240.,.STRAIGHT.", cedar))
        else:
            bedroom = room("F01", "Bedroom", (200, 200, z, 4000, 3400, 2850))
            family = room("F02", "Family room", (200, 4000, z, 5300, 3800, 2850))
            kitchen = room("F03", "Kitchen", (4400, 200, z, 3000, 2400, 2800))
            bath = room("F04", "Independent bath", (5700, 5600, z, 1200, 1300, 2250))
            spaces = [bedroom, family, kitchen, bath]
            # Leave a single stair opening in a contiguous floor footprint made of four slabs.
            for index, (x, y, width, depth) in enumerate([
                (0, 0, 12000, 2750), (0, 4300, 12000, 3700),
                (0, 2750, 7800, 1550), (11400, 2750, 600, 1550),
            ], start=1):
                elements.append(floor(f"First floor slab {index}", (x, y, z - 200, width, depth, 200)))
            elements.extend([
                floor("Roof slab", (0, 0, z + 2950, 12000, 8000, 140), "ROOF"),
                wall("South roof coping", (0, 0, z + 3090, 12000, 140, 60), metal),
                wall("North roof coping", (0, 7860, z + 3090, 12000, 140, 60), metal),
                wall("East roof coping", (11860, 140, z + 3090, 140, 7720, 60), metal),
                wall("West roof coping", (0, 140, z + 3090, 140, 7720, 60), metal),
                fill(south, "Upstairs bedroom window", (1000, 0, z + 900, 1800, 200, 1100), 1800, 1100, space=bedroom),
                fill(north, "Family room window", (1250, 7800, z + 850, 2400, 200, 1200), 2400, 1200, space=family),
                wall("Upstairs bedroom partition", (4200, 200, z, 200, 3400, 2850), partition),
                wall("Family room east partition", (5500, 4000, z, 200, 3800, 2850), partition),
                wall("Bath east partition", (6900, 5600, z, 200, 1500, 2250), partition),
                wall("Bath north partition", (5700, 6900, z, 1200, 200, 2250), partition),
            ])
        model.aggregates(storeys[level], spaces)
        model.contain(storeys[level], elements)

    model.write(path)


if __name__ == "__main__":
    build(Path(__file__).resolve().parents[1] / "public" / "samples" / "all-rules-house.ifc")
