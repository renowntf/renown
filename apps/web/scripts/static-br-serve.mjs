// Loaded before the site's server: `node --import ./static-br-serve.mjs
// server.js` (infra/dokploy/Dockerfile.web). Without the Brotli files or the
// list of ETags, or if they cannot be read, Next serves everything as it
// always did.

import { join } from "node:path";

import { readEtags, tagArtFirst } from "./art-etags.mjs";
import { brotliFiles, serveBrotliFirst } from "./static-br.mjs";

try {
	serveBrotliFirst(brotliFiles(join(process.cwd(), ".next", "static")));
} catch (error) {
	process.stderr.write(`Brotli files not served: ${error}\n`);
}

try {
	tagArtFirst(readEtags(join(process.cwd(), ".next", "art-etags.json")));
} catch (error) {
	process.stderr.write(`ETags of the art not served: ${error}\n`);
}
