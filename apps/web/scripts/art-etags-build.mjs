// Writes the list of the public files' ETags: `node scripts/art-etags-build.mjs`
// in apps/web, after `next build` (infra/dokploy/Dockerfile.web).

import { join } from "node:path";

import { writeEtags } from "./art-etags.mjs";

writeEtags(
	join(process.cwd(), "public"),
	join(process.cwd(), ".next", "art-etags.json")
);
process.stdout.write("ETags of the public files written\n");
