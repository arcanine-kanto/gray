import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

/** Architecture boundary: files in `files` may not import any of `names`. See docs/PLAN.md section 2. */
const forbidImports = (files, names, why) => ({
  files,
  rules: {
    "no-restricted-imports": [
      "error",
      { paths: names.map((name) => ({ name, message: why })), patterns: names.map((name) => ({ group: [`${name}/*`], message: why })) },
    ],
  },
});

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Rules and the shared domain model must stay pure: testable with mock data, no IFC / 3D / UI.
  forbidImports(
    ["src/lib/rules/**", "src/lib/domain/**", "src/lib/export/**"],
    ["web-ifc", "three", "react", "react-dom"],
    "Rules, domain types and export must not depend on web-ifc, three.js or React (keeps them unit-testable).",
  ),
  // UI code may use React and three.js, but only the parser layer (src/lib/ifc) may talk to web-ifc.
  // (Kept as a separate, non-overlapping file group: a later block replaces an earlier one for the same files.)
  forbidImports(
    ["src/components/**", "src/app/**"],
    ["web-ifc"],
    "Only src/lib/ifc may import web-ifc.",
  ),
  globalIgnores([".next/**", "out/**", "build/**", "next-env.d.ts"]),
]);

export default eslintConfig;
