import { z } from "zod";

import type { JsonSchema } from "./response-schemas";

// Request parts in OpenAPI terms, from the zod schemas the handlers decode
// with (zod 4's z.toJSONSchema, draft 2020-12 as OpenAPI 3.1 reads it). The
// input side is described: what a caller sends, before any default or
// transform.

export interface Parameter {
	readonly description?: string;
	readonly in: "path" | "query";
	readonly name: string;
	readonly required: boolean;
	readonly schema: JsonSchema;
}

/** The JSON Schema a caller's input must match, without `$schema`. */
export function requestSchema(schema: z.ZodType): JsonSchema {
	const { $schema: _dialect, ...rest } = z.toJSONSchema(schema, {
		io: "input",
		target: "draft-2020-12",
	});
	return rest;
}

/**
 * One parameter per field of a params or query object. A field's
 * description (zod `.describe`) becomes the parameter's.
 */
export function parameters(
	location: "path" | "query",
	schema: z.ZodObject
): Parameter[] {
	const json = requestSchema(schema) as {
		properties?: Record<string, JsonSchema>;
		required?: string[];
	};
	return Object.entries(json.properties ?? {}).map(([name, field]) => {
		const { description, ...fieldSchema } = field as JsonSchema & {
			description?: string;
		};
		return {
			...(description ? { description } : {}),
			in: location,
			name,
			required: location === "path" || (json.required ?? []).includes(name),
			schema: fieldSchema,
		};
	});
}

/**
 * The body of an action that takes no input but must be sent as JSON: the
 * JSON content type keeps another site from making a browser send it.
 */
export const ACTION_BODY = z
	.unknown()
	.describe(
		"Any JSON, for example {}. The body is not read; the JSON content type is required."
	);
