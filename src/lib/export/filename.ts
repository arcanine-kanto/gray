/** A safe, descriptive file name for an export, e.g. "my-house-compliance-unverified-2026-01-01.csv". Pure. */

const MAX_BASE_LENGTH = 60;

/**
 * @param modelFileName the IFC file's name (any characters, any extension)
 * @param extension     "csv" or "json"
 * @param isoDate       the report's timestamp; only the date part is used
 * @param unverified    true while the rules still hold placeholder values: said in the name so the file is never mistaken for a verified result
 */
export function exportFileName(modelFileName: string, extension: "csv" | "json", isoDate: string, unverified: boolean): string {
  const base = modelFileName
    .replace(/\.[^./\\]*$/, "") // drop the extension (.ifc)
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "") // drop accents
    .replace(/[^A-Za-z0-9]+/g, "-") // anything else (spaces, slashes, dots, control characters) becomes a hyphen
    .replace(/^-+|-+$/g, "")
    .slice(0, MAX_BASE_LENGTH)
    .replace(/-+$/g, "");
  const date = /^\d{4}-\d{2}-\d{2}/.test(isoDate) ? isoDate.slice(0, 10) : "undated";
  return [base || "model", "compliance", unverified ? "unverified" : null, date].filter(Boolean).join("-") + `.${extension}`;
}
