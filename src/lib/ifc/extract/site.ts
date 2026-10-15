/** The building as a whole: its IfcBuilding, the plot values it may declare, and how far its fabric extends. */
import { IFCBUILDING, IFCSITE } from "web-ifc";
import type { Box3, BuildingInfo, ElementMesh, SiteDeclared } from "@/lib/domain/types";
import { computeBounds } from "../geometry";
import { asNumber, asString } from "../ifc-values";
import { pickProperty, type PropertyIndex } from "../properties";
import type { IfcReader } from "../reader";

export function extractBuildingInfo(reader: IfcReader): BuildingInfo | null {
  const id = reader.idsOfType(IFCBUILDING)[0];
  const line = id === undefined ? null : reader.line(id);
  if (id === undefined || !line) return null;
  return { id: String(id), ifcGlobalId: asString(line.GlobalId) ?? "", name: asString(line.Name) ?? asString(line.LongName) ?? "Building" };
}

/** Pset_SiteCommon of the first IfcSite. Areas and lengths arrive in mm^2 / mm (the property index converts them). */
export function extractSiteDeclared(reader: IfcReader, props: PropertyIndex): SiteDeclared {
  const id = reader.idsOfType(IFCSITE)[0];
  const site = id === undefined ? null : props.propsOf(id);
  const read = (name: string) => {
    const value = site ? asNumber(pickProperty(site, ["Pset_SiteCommon"], name)) : null;
    return value !== null && value > 0 ? value : null;
  };
  return { totalAreaMm2: read("TotalArea"), floorAreaRatio: read("FloorAreaRatio"), buildingHeightLimitMm: read("BuildingHeightLimit") };
}

/** Types that are not part of the built fabric: room volumes and the voids cut for doors and windows. */
const NOT_FABRIC = new Set(["ifcspace", "ifcopeningelement"]);

/** Bounds of the meshes of elements on a storey. Off-storey objects (terrain, site trees) are left out, see BuildingModel.buildingBounds. */
export function storeyElementBounds(meshes: readonly ElementMesh[], storeyOf: (expressId: number) => string | null): Box3 | null {
  const bounds = computeBounds(meshes.filter((mesh) => !NOT_FABRIC.has(mesh.ifcType.toLowerCase()) && storeyOf(mesh.expressId) !== null));
  if (!bounds) return null;
  const [minX, minY, minZ] = bounds.min;
  const [maxX, maxY, maxZ] = bounds.max;
  return { min: { x: minX, y: minY, z: minZ }, max: { x: maxX, y: maxY, z: maxZ } };
}
