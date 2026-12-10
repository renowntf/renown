import { buildOpenApiDocument } from "./document";
import type { OpenApiDocument } from "./document-types";
import { OPERATIONS } from "./operations";
import { RESPONSE_SCHEMAS } from "./response-schemas";

// The document the API serves, built from its operations (./operations).
// The routes it leaves out are in ./excluded.ts.

let document: OpenApiDocument | undefined;

/** The OpenAPI document, built on first use from the committed schemas. */
export function publishedDocument(): OpenApiDocument {
	document ??= buildOpenApiDocument(OPERATIONS, RESPONSE_SCHEMAS);
	return document;
}
