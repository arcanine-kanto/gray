/** The bundled demo model (served from /public/samples). Licences are in public/samples/LICENSES.md. */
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
    description: "A real two-storey apartment model with rooms, doors, windows and stairs.",
    schema: "IFC2X3",
    sizeBytes: 2380763,
  },
];

export function sampleUrl(sample: SampleModel): string {
  return `/samples/${sample.file}`;
}
