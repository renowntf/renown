// Writes the Renown API's OpenAPI files from the API's own code:
//   apps/server/src/openapi/response-schemas.generated.json
//     the answer types (apps/server/src/openapi/types) as JSON Schema
//   apps/server/openapi.generated.json
//     the whole document
//   apps/fumadocs/openapi/renown-public.generated.json
//     the same document, which the docs site renders at /docs/api
//
//   bun tools/generate-openapi.ts            writes all three files
//   bun tools/generate-openapi.ts --check    fails when one is stale
//
// Run it after changing a route, its request schema or an answer type
// (`bun run openapi` in apps/server does the same). The API serves the same
// document at GET /api/renown/openapi.json.
import { readFileSync, writeFileSync } from "node:fs";
import { relative } from "node:path";

import {
	DOCS_SPEC_FILE,
	formatJson,
	generateOpenApi,
	RESPONSE_SCHEMAS_FILE,
	SPEC_FILE,
} from "../apps/server/src/openapi/generate";

const { document, schemas } = generateOpenApi();
const files = [
	{ content: formatJson(schemas), path: RESPONSE_SCHEMAS_FILE },
	{ content: formatJson(document), path: SPEC_FILE },
	{ content: formatJson(document), path: DOCS_SPEC_FILE },
];

function readOrEmpty(path: string): string {
	try {
		// A Windows checkout may hold the file with CRLF line ends.
		return readFileSync(path, "utf8").replaceAll("\r\n", "\n");
	} catch {
		return "";
	}
}

const check = process.argv.includes("--check");
const stale = files.filter(
	({ content, path }) => readOrEmpty(path) !== content
);
const shown = (path: string) => relative(process.cwd(), path);

if (check) {
	for (const { path } of stale) {
		console.error(`Stale: ${shown(path)}. Run bun tools/generate-openapi.ts.`);
	}
	process.exit(stale.length === 0 ? 0 : 1);
}

for (const { content, path } of stale) {
	writeFileSync(path, content);
	console.log(`Wrote ${shown(path)}`);
}
const operations = Object.values(document.paths).flatMap(Object.keys).length;
console.log(
	`${operations} operations, ${Object.keys(schemas).length} schemas${stale.length === 0 ? ", already up to date" : ""}.`
);
