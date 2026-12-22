// Loaded before the site's server: `node --import ./static-br-serve.mjs
// server.js` (infra/dokploy/Dockerfile.web). Without the files, or if they
// cannot be read, Next serves everything as it always did.

import { join } from "node:path";

import { brotliFiles, serveBrotliFirst } from "./static-br.mjs";

try {
	serveBrotliFirst(brotliFiles(join(process.cwd(), ".next", "static")));
} catch (error) {
	process.stderr.write(`Brotli files not served: ${error}\n`);
}
