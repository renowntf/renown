import generated from "./response-schemas.generated.json";

// The JSON Schema of every answer type ./types re-exports, made from the
// TypeScript types by ./generate-response-schemas.ts and committed, so the
// running API serves them without the TypeScript compiler. Regenerate with
// `bun run openapi` in apps/server after changing an answer type.

/** A JSON Schema (draft 2020-12, as OpenAPI 3.1 reads it). */
export interface JsonSchema {
	readonly [keyword: string]: unknown;
}

/** The name of an answer type: a key of the document's components.schemas. */
export type ResponseSchemaName = keyof typeof generated;

/** Every generated answer schema, keyed by its components.schemas name. */
export const RESPONSE_SCHEMAS: Readonly<Record<string, JsonSchema>> = generated;
