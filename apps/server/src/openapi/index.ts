import { buildOpenApiDocument } from "./document";
import type { OpenApiDocument } from "./document-types";
import { OPERATIONS } from "./operations";
import { RESPONSE_SCHEMAS } from "./response-schemas";

// The published API: its operations (./operations), the routes left out
// (./excluded.ts) and the document the API serves.

export { EXCLUDED_ROUTES } from "./excluded";
export { OPERATIONS } from "./operations";

let document: OpenApiDocument | undefined;

/** The OpenAPI document, built on first use from the committed schemas. */
export function publishedDocument(): OpenApiDocument {
	document ??= buildOpenApiDocument(OPERATIONS, RESPONSE_SCHEMAS);
	return document;
}
