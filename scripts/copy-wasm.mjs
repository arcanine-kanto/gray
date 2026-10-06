// Copies web-ifc's WebAssembly binary into public/wasm so the browser can fetch it at /wasm/web-ifc.wasm.
// Runs on postinstall and before dev/build (idempotent), so the file always matches the installed web-ifc version.
// public/wasm is git-ignored: it is a build artefact, not source.
import { copyFileSync, mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";

const require = createRequire(import.meta.url);
// The package.json "exports" map exposes ./web-ifc.wasm (single-threaded build; no special HTTP headers needed).
const source = require.resolve("web-ifc/web-ifc.wasm");
const targetDir = path.join(process.cwd(), "public", "wasm");

mkdirSync(targetDir, { recursive: true });
copyFileSync(source, path.join(targetDir, "web-ifc.wasm"));
console.log(`copied web-ifc.wasm -> public/wasm/ (from ${path.relative(process.cwd(), source)})`);
