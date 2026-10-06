import { describe, expect, it } from "vitest";
import { computeBounds, ElementGeometryBuilder, webIfcToIfcMm } from "./geometry";

const IDENTITY = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];

/** One triangle as web-ifc lays it out: x,y,z,nx,ny,nz per vertex. */
function triangle(a: number[], b: number[], c: number[]): number[] {
  return [...a, 0, 0, 1, ...b, 0, 0, 1, ...c, 0, 0, 1];
}

describe("webIfcToIfcMm", () => {
  it("undoes web-ifc's Y-up output: (x, y, z) metres -> IFC (x, -z, y) millimetres", () => {
    // Values measured in Phase 2: an IFC box at y 5000..6000 mm, z 7000..10000 mm came out of web-ifc
    // as y 7..10 m and z -6..-5 m.
    expect(webIfcToIfcMm(2, 10, -5)).toEqual([2000, 5000, 10000]);
    expect(webIfcToIfcMm(0, 7, -6)).toEqual([0, 6000, 7000]);
  });

  it("is a pure rotation: it keeps the right-handed orientation (determinant +1)", () => {
    const [ex, ey, ez] = [webIfcToIfcMm(1, 0, 0), webIfcToIfcMm(0, 1, 0), webIfcToIfcMm(0, 0, 1)];
    const det =
      ex[0] * (ey[1] * ez[2] - ey[2] * ez[1]) - ex[1] * (ey[0] * ez[2] - ey[2] * ez[0]) + ex[2] * (ey[0] * ez[1] - ey[1] * ez[0]);
    expect(det).toBeGreaterThan(0);
  });
});

describe("ElementGeometryBuilder", () => {
  it("applies the placement matrix, then converts axes and units", () => {
    const builder = new ElementGeometryBuilder();
    // translate by (1, 2, 3) metres in web-ifc space (column-major: translation in elements 12..14)
    const matrix = [...IDENTITY];
    matrix[12] = 1;
    matrix[13] = 2;
    matrix[14] = 3;
    builder.addPlacedGeometry(triangle([0, 0, 0], [1, 0, 0], [0, 1, 0]), [0, 1, 2], matrix, [1, 0, 0, 1]);
    const mesh = builder.build();
    expect(Array.from(mesh!.positions)).toEqual([1000, -3000, 2000, 2000, -3000, 2000, 1000, -3000, 3000]);
    expect(Array.from(mesh!.indices)).toEqual([0, 1, 2]);
  });

  it("merges several placed geometries and offsets their indices", () => {
    const builder = new ElementGeometryBuilder();
    const t = triangle([0, 0, 0], [1, 0, 0], [0, 1, 0]);
    builder.addPlacedGeometry(t, [0, 1, 2], IDENTITY, [1, 0, 0, 1]);
    builder.addPlacedGeometry(t, [0, 1, 2], IDENTITY, [0, 0, 1, 0.5]);
    const mesh = builder.build()!;
    expect(mesh.positions.length).toBe(18);
    expect(Array.from(mesh.indices)).toEqual([0, 1, 2, 3, 4, 5]);
  });

  it("picks the colour covering the most triangles", () => {
    const builder = new ElementGeometryBuilder();
    const t = triangle([0, 0, 0], [1, 0, 0], [0, 1, 0]);
    builder.addPlacedGeometry(t, [0, 1, 2], IDENTITY, [1, 0, 0, 1]); // 1 triangle red
    builder.addPlacedGeometry(t, [0, 1, 2, 0, 1, 2], IDENTITY, [0, 1, 0, 1]); // 2 triangles green
    expect(builder.build()!.color).toEqual([0, 1, 0, 1]);
  });

  it("copies the vertex data (web-ifc buffers are views on WASM memory that get freed)", () => {
    const builder = new ElementGeometryBuilder();
    const source = new Float32Array(triangle([0, 0, 0], [1, 0, 0], [0, 1, 0]));
    builder.addPlacedGeometry(source, [0, 1, 2], IDENTITY, [1, 1, 1, 1]);
    source.fill(99);
    expect(builder.build()!.positions[3]).toBe(1000);
  });

  it("returns null for an element without triangles", () => {
    expect(new ElementGeometryBuilder().build()).toBeNull();
    const builder = new ElementGeometryBuilder();
    builder.addPlacedGeometry([], [], IDENTITY, [1, 1, 1, 1]);
    expect(builder.build()).toBeNull();
  });
});

describe("computeBounds", () => {
  it("returns min and max over all meshes", () => {
    const meshes = [{ positions: new Float32Array([0, 0, 0, 10, 20, 30]) }, { positions: new Float32Array([-5, 100, 2]) }];
    expect(computeBounds(meshes)).toEqual({ min: [-5, 0, 0], max: [10, 100, 30] });
  });
  it("returns null for no geometry", () => {
    expect(computeBounds([])).toBeNull();
  });
});
