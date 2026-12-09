import { EMPTY_PROJECT, type ProjectInfo } from "./domain/project";
import { ROOM_USE_LABELS, type RoomUses } from "./domain/room-use";
import { PLINTH_CLEARANCE_FIELD, PROJECT_FIELDS } from "./project-fields";
import { defaultRuleDefinitions } from "./rules/config";
import { isNumericKind } from "./rules/param-editing";
import type { ParamMeta, ParamValue, RuleDefinition, RuleParams } from "./rules/types";

const FORMAT = "articuno-review";
const VERSION = 1;

export interface ReviewNotes {
  title: string;
  reviewer: string;
  notes: string;
}

export const EMPTY_REVIEW_NOTES: ReviewNotes = { title: "", reviewer: "", notes: "" };

export interface ReviewSession {
  model: { name: string; sha256: string };
  project: ProjectInfo;
  review: ReviewNotes;
  rules: RuleDefinition[];
}

export async function reviewModelHash(buffer: ArrayBuffer) {
  if (!globalThis.crypto?.subtle) throw new Error("Open the app over HTTPS or localhost to verify the IFC before saving or restoring a review.");
  const digest = await crypto.subtle.digest("SHA-256", buffer);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export function serializeReview({ model, project, review, rules }: ReviewSession): string {
  return JSON.stringify({
    format: FORMAT,
    version: VERSION,
    model,
    project,
    review,
    rules: rules.map(({ id, enabled, params, clauseRef }) => ({ id, enabled, params, clauseRef })),
  }, null, 2) + "\n";
}

function object(value: unknown, label: string): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) throw new Error(`The review file has invalid ${label}.`);
  return value as Record<string, unknown>;
}

function readProject(raw: unknown): ProjectInfo {
  const saved = object(raw, "project details");
  const project = { ...EMPTY_PROJECT };
  for (const field of [...PROJECT_FIELDS, PLINTH_CLEARANCE_FIELD]) {
    const value = saved[field.key];
    if (value === undefined || value === null) continue;
    if (typeof value !== "number" || !Number.isFinite(value) || (field.key !== "plinthClearanceMm" && value <= 0)) {
      throw new Error(`The saved ${field.label.toLowerCase()} must be a valid measurement.`);
    }
    project[field.key] = value;
  }
  const datum = saved.plinthDatum;
  if (datum === "ground" || datum === "high-flood") project.plinthDatum = datum;
  else if (datum != null || project.plinthClearanceMm != null) throw new Error("The review file is missing a valid plinth reference level.");
  if (saved.roomUses !== undefined) {
    const roomUses: RoomUses = {};
    for (const [id, use] of Object.entries(object(saved.roomUses, "room assignments"))) {
      if (!/^\d+$/.test(id) || typeof use !== "string" || !Object.hasOwn(ROOM_USE_LABELS, use)) {
        throw new Error("The review file contains an invalid room assignment.");
      }
      roomUses[id] = use as keyof typeof ROOM_USE_LABELS;
    }
    project.roomUses = roomUses;
  }
  return project;
}

function isValidParam(value: unknown, meta: ParamMeta): value is ParamValue {
  if (meta.kind === "boolean") return typeof value === "boolean";
  if (meta.kind === "text-list") return Array.isArray(value) && value.every((word) => typeof word === "string");
  return isNumericKind(meta.kind) && typeof value === "number" && Number.isFinite(value) &&
    value >= (meta.min ?? -Infinity) && value <= (meta.max ?? Infinity);
}

export function parseReview(source: string): ReviewSession {
  const raw = object(JSON.parse(source), "contents");
  if (raw.format !== FORMAT || raw.version !== VERSION) throw new Error("Choose an Articuno review file saved with Save review.");
  const model = object(raw.model, "IFC reference");
  if (typeof model.name !== "string" || !model.name || typeof model.sha256 !== "string" || !/^[a-f0-9]{64}$/.test(model.sha256)) {
    throw new Error("The review file is missing its IFC reference.");
  }
  const review = object(raw.review, "review details");
  const { title, reviewer, notes } = review;
  if (typeof title !== "string" || typeof reviewer !== "string" || typeof notes !== "string") throw new Error("The review file has invalid review details.");

  const defaults = defaultRuleDefinitions();
  if (!Array.isArray(raw.rules) || raw.rules.length !== defaults.length) throw new Error("This review was saved with a different set of rules.");
  const preferences = new Map(raw.rules.map((item) => {
    const rule = object(item, "rule preferences");
    return [rule.id, rule];
  }));
  const rules = defaults.map((rule) => {
    const saved = preferences.get(rule.id);
    if (!saved || saved.clauseRef !== rule.clauseRef || typeof saved.enabled !== "boolean") {
      throw new Error(`The saved rule ${rule.name} does not match this version of Articuno.`);
    }
    const params = object(saved.params, `settings for ${rule.name}`);
    const restored: RuleParams = { ...rule.params };
    for (const meta of rule.paramMeta) {
      const value = params[meta.key];
      if (!isValidParam(value, meta) || (rule.verified && value !== rule.params[meta.key])) {
        throw new Error(`The review file has an invalid setting for ${rule.name}.`);
      }
      restored[meta.key] = value;
    }
    return { ...rule, enabled: saved.enabled, params: restored };
  });

  return { model: { name: model.name, sha256: model.sha256 }, project: readProject(raw.project), review: { title, reviewer, notes }, rules };
}
