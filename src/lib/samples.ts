/** Catalogue of bundled sample IFC files (served from /public/samples). Licences are in public/samples/LICENSES.md. */
export interface SampleModel {
  id: string;
  /** File name inside /public/samples */
  file: string;
  name: string;
  description: string;
  schema: string;
  sizeBytes: number;
}

export const SAMPLES: readonly SampleModel[] = [
  {
    id: "duplex-apartment",
    file: "duplex-apartment-ifc2x3.ifc",
    name: "Duplex apartment",
    description: "Two-storey residential building with doors and windows. Widely used test model.",
    schema: "IFC2X3",
    sizeBytes: 2380763,
  },
  {
    id: "simple-building-ifc4",
    file: "simple-building-architecture-ifc4.ifc",
    name: "Simple building (IFC4)",
    description: "Small building: 4 walls, 3 slabs, a roof, 2 spaces.",
    schema: "IFC4",
    sizeBytes: 142325,
  },
  {
    id: "simple-building-ifc4x3",
    file: "simple-building-architecture-ifc4x3.ifc",
    name: "Simple building (IFC4.3)",
    description: "The same small building exported as IFC4.3.",
    schema: "IFC4X3",
    sizeBytes: 141965,
  },
  {
    id: "sports-hall",
    file: "sports-hall-ifc4.ifc",
    name: "Sports hall",
    description: "Revit-exported sports hall in Amersfoort: 21 doors, 69 windows, 48 rooms with area quantities.",
    schema: "IFC4",
    sizeBytes: 2959580,
  },
  {
    id: "wall-with-window",
    file: "wall-with-opening-and-window-ifc4.ifc",
    name: "Wall with window",
    description: "A single wall with an opening and a window. Tiny.",
    schema: "IFC4",
    sizeBytes: 12492,
  },
];

export function sampleUrl(sample: SampleModel): string {
  return `/samples/${sample.file}`;
}
