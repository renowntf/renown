import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";

import {
	DOCS_SPEC_FILE,
	type GeneratedOpenApi,
	generateOpenApi,
	RESPONSE_SCHEMAS_FILE,
	SPEC_FILE,
} from "./openapi/generate";
import { TAGS } from "./openapi/tags";

// The committed OpenAPI files are what a fresh build makes from the code
// today, so a route, schema or answer type changed without
// `bun tools/generate-openapi.ts` fails here. And the document holds
// together: every reference resolves and every tag has operations.

// The generator compiles the server's types once: give it time.
const GENERATE_TIMEOUT_MS = 120_000;

let fresh: GeneratedOpenApi | undefined;
function generated(): GeneratedOpenApi {
	fresh ??= generateOpenApi();
	return fresh;
}

function readJson(path: string): unknown {
	return JSON.parse(readFileSync(path, "utf8"));
}

function refs(value: unknown): string[] {
	if (Array.isArray(value)) {
		return value.flatMap(refs);
	}
	if (value === null || typeof value !== "object") {
		return [];
	}
	return Object.entries(value).flatMap(([name, inner]) =>
		name === "$ref" && typeof inner === "string" ? [inner] : refs(inner)
	);
}

describe("committed OpenAPI files", () => {
	test(
		"the answer schemas match a fresh generation",
		() => {
			expect(readJson(RESPONSE_SCHEMAS_FILE)).toEqual(generated().schemas);
		},
		GENERATE_TIMEOUT_MS
	);

	test(
		"the document matches a fresh generation",
		() => {
			expect(readJson(SPEC_FILE)).toEqual(generated().document);
		},
		GENERATE_TIMEOUT_MS
	);

	test("the docs site's copy is the same document", () => {
		expect(readJson(DOCS_SPEC_FILE)).toEqual(readJson(SPEC_FILE));
	});
});

describe("the OpenAPI document", () => {
	const document = readJson(SPEC_FILE) as GeneratedOpenApi["document"];

	test("every reference points at a component schema", () => {
		const prefix = "#/components/schemas/";
		const broken = refs(document).filter(
			(ref) =>
				!(
					ref.startsWith(prefix) &&
					ref.slice(prefix.length) in document.components.schemas
				)
		);
		expect(broken).toEqual([]);
	});

	test("every tag has an operation", () => {
		const used = new Set(
			Object.values(document.paths).flatMap((item) =>
				Object.values(item).flatMap((operation) => operation?.tags ?? [])
			)
		);
		expect(
			TAGS.map(({ name }) => name).filter((name) => !used.has(name))
		).toEqual([]);
	});

	test("no answer is an untyped object", () => {
		const untyped = Object.entries(document.components.schemas)
			.filter(
				([, schema]) =>
					schema.type === "object" &&
					!("properties" in schema) &&
					!("additionalProperties" in schema) &&
					!("patternProperties" in schema)
			)
			.map(([name]) => name);
		expect(untyped).toEqual([]);
	});
});
