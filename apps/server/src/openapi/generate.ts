import { fileURLToPath } from "node:url";

import { buildOpenApiDocument } from "./document";
import type { OpenApiDocument } from "./document-types";
import { generateResponseSchemas } from "./generate-response-schemas";
import { OPERATIONS } from "./operations";
import type { JsonSchema } from "./response-schemas";

// The committed files the OpenAPI build writes (tools/generate-openapi.ts)
// and openapi-spec.test.ts compares against a fresh build:
//   src/openapi/response-schemas.generated.json: the answer types as JSON
//     Schema, which the running API reads.
//   openapi.generated.json: the whole document, as the API serves it.
//   ../fumadocs/openapi/renown-public.generated.json: the same document for
//     the docs site, which renders it at /docs/api without calling the API.
//     The docs image is built from apps/fumadocs alone, so it needs its own
//     copy. The `.generated.json` names keep Biome and the line limit
//     (tools/check-file-lines.ts) off all three.

const SERVER_DIR = new URL("../../", import.meta.url);

export const RESPONSE_SCHEMAS_FILE = fileURLToPath(
	new URL("src/openapi/response-schemas.generated.json", SERVER_DIR)
);
export const SPEC_FILE = fileURLToPath(
	new URL("openapi.generated.json", SERVER_DIR)
);
export const DOCS_SPEC_FILE = fileURLToPath(
	new URL("../fumadocs/openapi/renown-public.generated.json", SERVER_DIR)
);

export interface GeneratedOpenApi {
	document: OpenApiDocument;
	schemas: Record<string, JsonSchema>;
}

/** Both files' contents, made fresh from the code. */
export function generateOpenApi(): GeneratedOpenApi {
	const schemas = generateResponseSchemas();
	return { document: buildOpenApiDocument(OPERATIONS, schemas), schemas };
}

/** JSON as the committed files hold it: tabs, and a newline at the end. */
export function formatJson(value: unknown): string {
	return `${JSON.stringify(value, null, "\t")}\n`;
}
