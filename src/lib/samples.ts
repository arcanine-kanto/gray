import type { ProjectInfo } from "./domain/project";

/** Bundled demo models served from /public/samples. */
export interface SampleModel {
  id: string;
  /** File name inside /public/samples */
  file: string;
  name: string;
  description: string;
  schema: string;
  sizeBytes: number;
  /** Inputs supplied only when this sample is chosen from the demo panel. */
  scenario?: { project: Partial<ProjectInfo>; enableAllRules: boolean };
}

export const SAMPLES: readonly SampleModel[] = [
  {
    id: "all-rules-house",
    file: "all-rules-house.ifc",
    name: "All-rules house",
    description: "Synthetic two-storey house with demo site inputs. Enables all 13 checks, including the optional placeholder rules.",
    schema: "IFC4",
    sizeBytes: 54533,
    scenario: { project: { plinthDatum: "ground", plinthClearanceMm: 250 }, enableAllRules: true },
  },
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
