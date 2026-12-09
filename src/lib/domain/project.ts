/**
 * Facts about the project that decide plot-level rules but that IFC files rarely hold (none of our five samples does):
 * entered by the user in "Project details". Plain data, in millimetres like the rest of the domain.
 *
 * `null` = not entered. It is never guessed: a rule that needs a missing value reports the building as "could not check".
 */
import type { RoomUses } from "./room-use";
import type { Mm, Mm2 } from "./types";

export type PlinthDatum = "ground" | "high-flood";

export interface ProjectInfo {
  /** Plot area, from the 7/12 extract or the sanctioned layout. */
  plotAreaMm2: Mm2 | null;
  /** Permissible FSI for this plot (base, premium and TDR as applicable), from the architect's area statement. */
  permissibleFsi: number | null;
  /** An extra height limit from outside the building rules, e.g. an AAI height NOC near Lohegaon airport. Optional. */
  heightLimitMm: Mm | null;
  /** The building height as the architect measures it under the regulation. Optional: it overrides the estimate from the model. */
  declaredHeightMm: Mm | null;
  /** The surveyed reference level and the signed difference from it to the building plinth. */
  plinthDatum?: PlinthDatum | null;
  plinthClearanceMm?: Mm | null;
  /** Reviewer-assigned uses keyed by express ID within the reviewed IFC file. */
  roomUses?: RoomUses;
}

export const EMPTY_PROJECT: ProjectInfo = Object.freeze({ plotAreaMm2: null, permissibleFsi: null, heightLimitMm: null, declaredHeightMm: null });
