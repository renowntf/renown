// Writes the Brotli files of a finished build: `node scripts/static-br-build.mjs`
// in apps/web, after `next build` (infra/dokploy/Dockerfile.web).

import { join } from "node:path";

import { compressStatic } from "./static-br.mjs";

const { after, before, files } = compressStatic(
	join(process.cwd(), ".next", "static")
);
const kb = (/** @type {number} */ bytes) => Math.round(bytes / 1024);
process.stdout.write(
	`Brotli: ${files} files, ${kb(before)} KB to ${kb(after)} KB\n`
);
