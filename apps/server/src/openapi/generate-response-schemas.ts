import { fileURLToPath } from "node:url";

import { createGenerator } from "ts-json-schema-generator";

import { componentName } from "./component-name";
import type { JsonSchema } from "./response-schemas";

// Turns the answer types ./types re-exports into JSON Schema with
// ts-json-schema-generator, for components.schemas. A build step only: the
// running API reads the committed result (./response-schemas.generated.json)
// and never loads the TypeScript compiler.

const SERVER_DIR = fileURLToPath(new URL("../../", import.meta.url));
const COMPONENT_REF = "#/components/schemas/";
const DEFINITION_REF = "#/definitions/";

/** Points the generator's `#/definitions/` references at components. */
function rewriteRefs(value: unknown): unknown {
	if (Array.isArray(value)) {
		return value.map(rewriteRefs);
	}
	if (value === null || typeof value !== "object") {
		return value;
	}
	const entries = Object.entries(value).map(([key, inner]) => {
		if (
			key === "$ref" &&
			typeof inner === "string" &&
			inner.startsWith(DEFINITION_REF)
		) {
			const name = decodeURIComponent(inner.slice(DEFINITION_REF.length));
			return [key, `${COMPONENT_REF}${componentName(name)}`];
		}
		return [key, rewriteRefs(inner)];
	});
	return Object.fromEntries(entries);
}

/**
 * The JSON Schema of every type ./types exports and of each named type they
 * use, keyed by component name in alphabetical order, so the output is the
 * same on every run.
 */
export function generateResponseSchemas(): Record<string, JsonSchema> {
	const generator = createGenerator({
		additionalProperties: false,
		expose: "export",
		jsDoc: "extended",
		path: `${SERVER_DIR}src/openapi/types/*.ts`.replaceAll("\\", "/"),
		skipTypeCheck: true,
		sortProps: true,
		topRef: true,
		tsconfig: `${SERVER_DIR}tsconfig.json`,
		type: "*",
	});
	const definitions = generator.createSchema("*").definitions ?? {};
	const schemas: Record<string, JsonSchema> = {};
	for (const name of Object.keys(definitions).sort()) {
		const key = componentName(name);
		if (key in schemas) {
			throw new Error(`Two answer types share the schema name ${key}`);
		}
		schemas[key] = rewriteRefs(definitions[name]) as JsonSchema;
	}
	return schemas;
}
