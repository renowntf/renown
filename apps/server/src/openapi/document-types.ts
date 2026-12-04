import type { Parameter } from "./request-schemas";
import type { JsonSchema } from "./response-schemas";
import type { HttpMethod } from "./spec-types";

// The OpenAPI 3.1 objects ./document.ts writes, as far as this API uses
// them. GET /api/renown/openapi.json answers an `OpenApiDocument`.

export interface MediaType {
	schema: JsonSchema;
}

export interface ResponseObject {
	content?: Record<string, MediaType>;
	description: string;
	headers?: Record<string, { description: string; schema: JsonSchema }>;
}

export interface OperationObject {
	description: string;
	operationId: string;
	parameters?: Parameter[];
	requestBody?: { content: Record<string, MediaType>; required: boolean };
	/** Keyed by HTTP status. */
	responses: Record<string, ResponseObject>;
	/** Empty for a public route; `{}` in the list makes the session optional. */
	security: Record<string, string[]>[];
	summary: string;
	tags: string[];
}

export type PathItem = Partial<Record<HttpMethod, OperationObject>>;

export interface SecurityScheme {
	description: string;
	in: "cookie";
	name: string;
	type: "apiKey";
}

/** The published description of the Renown API. */
export interface OpenApiDocument {
	components: {
		schemas: Record<string, JsonSchema>;
		securitySchemes: Record<string, SecurityScheme>;
	};
	info: { description: string; title: string; version: string };
	jsonSchemaDialect: string;
	openapi: "3.1.0";
	/** Keyed by path, with `{name}` path parameters. */
	paths: Record<string, PathItem>;
	servers: { description: string; url: string }[];
	tags: { description: string; name: string }[];
}
