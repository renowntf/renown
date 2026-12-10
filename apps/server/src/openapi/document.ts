import { bodyLimitFor } from "../body-limits";
import { componentName } from "./component-name";
import type {
	OpenApiDocument,
	OperationObject,
	PathItem,
	ResponseObject,
} from "./document-types";
import { type Parameter, parameters, requestSchema } from "./request-schemas";
import type { JsonSchema } from "./response-schemas";
import type {
	Access,
	ErrorStatus,
	HttpMethod,
	OperationSpec,
	SuccessAnswer,
} from "./spec-types";
import { TAGS } from "./tags";

// Builds the OpenAPI 3.1 document of the published API from the operations
// of ./operations and the generated answer schemas. The same function makes
// the committed file (tools/generate-openapi.ts) and the document the API
// serves at GET /api/renown/openapi.json, so both say the same thing.

export const API_ORIGIN = "https://api.renown.tf";
export const SPEC_PATH = "/api/renown/openapi.json";

/** The cookie Better Auth sets on an https API (it adds `__Secure-`). */
export const SESSION_COOKIE = "__Secure-better-auth.session_token";
const SECURITY_SCHEME = "steamSession";
const ERROR_SCHEMA = "ErrorAnswer";
const PATH_PARAMETER = /:([A-Za-z0-9_]+)/g;
const WORD_BREAK = /[-_.]/;

const DESCRIPTION = `The Renown API behind renown.tf: the lobby and queue, parties, records, progress, seasons and the shop. This document lists every route a visitor or a signed-in player can call. Admin routes, game server routes and webhooks are left out.

**Sessions.** Signed-in routes read the Better Auth session cookie that Steam sign-in on renown.tf sets. Browsers send it with \`credentials: "include"\` from renown.tf; the API's CORS allows that site only.

**Errors.** Every refusal answers JSON of the form \`{ "error": "..." }\` with a 4xx status, or 503 when a store behind the route is down. A body over a route's size limit answers 413 with the same shape.

**Caching.** Public reads send \`Cache-Control: public\` with a short max-age. Answers for one player send \`private, no-store\`.`;

/** `/api/renown/timer/runs/:runId` as OpenAPI writes it. */
export function openApiPath(path: string): string {
	return path.replace(PATH_PARAMETER, "{$1}");
}

function pascal(word: string): string {
	return word.charAt(0).toUpperCase() + word.slice(1);
}

/** A stable operation id: `getTimerRunsByRunId` for GET /timer/runs/:runId. */
export function operationId(method: HttpMethod, path: string): string {
	const segments = path
		.replace(/^\/api\/renown/, "")
		.split("/")
		.filter(Boolean)
		.map((segment) =>
			segment.startsWith(":")
				? `By${pascal(segment.slice(1))}`
				: segment.split(WORD_BREAK).map(pascal).join("")
		);
	return `${method}${segments.join("") || "Root"}`;
}

function jsonContent(name: string): ResponseObject["content"] {
	return {
		"application/json": {
			schema: { $ref: `#/components/schemas/${componentName(name)}` },
		},
	};
}

function successResponse(
	answer: SuccessAnswer
): Record<string, ResponseObject> {
	if ("json" in answer) {
		return {
			[answer.status ?? 200]: {
				content: jsonContent(answer.json),
				description: answer.description,
			},
		};
	}
	if ("text" in answer) {
		return {
			200: {
				content: { "text/plain": { schema: { type: "string" } } },
				description: answer.description,
			},
		};
	}
	if ("csv" in answer) {
		return {
			200: {
				content: { "text/csv": { schema: { type: "string" } } },
				description: answer.description,
			},
		};
	}
	if ("stream" in answer) {
		return {
			200: {
				content: {
					"text/event-stream": {
						schema: {
							$ref: `#/components/schemas/${componentName(answer.stream)}`,
						},
					},
				},
				description: answer.description,
			},
		};
	}
	if ("empty" in answer) {
		return { [answer.empty]: { description: answer.description } };
	}
	return {
		[answer.redirect]: {
			description: answer.description,
			headers: {
				Location: {
					description: "Where the redirect goes.",
					schema: { type: "string" },
				},
			},
		},
	};
}

const HAS_BODY = new Set<HttpMethod>(["patch", "post", "put"]);

function errorResponses(
	operation: OperationSpec
): Record<string, ResponseObject> {
	const errors: Partial<Record<ErrorStatus | 413, string>> = {
		...operation.errors,
	};
	if (operation.access === "session" && !errors[401]) {
		errors[401] = "No signed-in session.";
	}
	const limit = HAS_BODY.has(operation.method)
		? bodyLimitFor(operation.path)
		: undefined;
	if (limit) {
		errors[413] = `The body is over ${limit.maxSize} bytes ("${limit.error}").`;
	}
	return Object.fromEntries(
		Object.entries(errors)
			.sort(([a], [b]) => Number(a) - Number(b))
			.map(([status, description]) => [
				status,
				{ content: jsonContent(ERROR_SCHEMA), description },
			])
	);
}

const SECURITY: Record<Access, Record<string, string[]>[]> = {
	"optional-session": [{}, { [SECURITY_SCHEME]: [] }],
	public: [],
	session: [{ [SECURITY_SCHEME]: [] }],
};

/** Path parameters named in the path and in `params` must be the same. */
function checkPathParameters(operation: OperationSpec): void {
	const inPath = [...operation.path.matchAll(PATH_PARAMETER)]
		.map((match) => match[1])
		.sort();
	const declared = Object.keys(operation.params?.shape ?? {}).sort();
	if (inPath.join() !== declared.join()) {
		throw new Error(
			`${operation.method.toUpperCase()} ${operation.path} declares path parameters [${declared}] but its path has [${inPath}]`
		);
	}
}

function operationObject(operation: OperationSpec): OperationObject {
	checkPathParameters(operation);
	const params: Parameter[] = [
		...(operation.params ? parameters("path", operation.params) : []),
		...(operation.query ? parameters("query", operation.query) : []),
	];
	return {
		description: operation.description,
		operationId: operationId(operation.method, operation.path),
		...(params.length > 0 ? { parameters: params } : {}),
		...(operation.body
			? {
					requestBody: {
						content: {
							"application/json": { schema: requestSchema(operation.body) },
						},
						required: true,
					},
				}
			: {}),
		responses: {
			...successResponse(operation.response),
			...errorResponses(operation),
		},
		security: SECURITY[operation.access],
		summary: operation.summary,
		tags: [operation.tag],
	};
}

/** Every schema name an operation answers with must have been generated. */
function checkResponseNames(
	operations: readonly OperationSpec[],
	schemas: Readonly<Record<string, JsonSchema>>
): void {
	const names = operations.flatMap(({ response }) => {
		if ("json" in response) {
			return [response.json];
		}
		return "stream" in response ? [response.stream] : [];
	});
	for (const name of [...names, ERROR_SCHEMA]) {
		if (!(componentName(name) in schemas)) {
			throw new Error(`No generated schema for the answer type ${name}`);
		}
	}
}

/** The OpenAPI 3.1 document of the given operations. */
export function buildOpenApiDocument(
	operations: readonly OperationSpec[],
	schemas: Readonly<Record<string, JsonSchema>>
): OpenApiDocument {
	checkResponseNames(operations, schemas);
	const paths: Record<string, PathItem> = {};
	for (const operation of operations) {
		const path = openApiPath(operation.path);
		const item = paths[path] ?? {};
		if (item[operation.method]) {
			throw new Error(
				`${operation.method.toUpperCase()} ${operation.path} is described twice`
			);
		}
		item[operation.method] = operationObject(operation);
		paths[path] = item;
	}
	const sortedPaths = Object.fromEntries(
		Object.entries(paths).sort(([a], [b]) => (a < b ? -1 : 1))
	);
	return {
		components: {
			schemas: { ...schemas },
			securitySchemes: {
				[SECURITY_SCHEME]: {
					description:
						"The Better Auth session cookie that Steam sign-in on renown.tf sets. On an API served over plain http (a local one) the cookie has no `__Secure-` prefix.",
					in: "cookie",
					name: SESSION_COOKIE,
					type: "apiKey",
				},
			},
		},
		info: {
			description: DESCRIPTION,
			title: "Renown API",
			version: "1.0.0",
		},
		jsonSchemaDialect: "https://spec.openapis.org/oas/3.1/dialect/base",
		openapi: "3.1.0",
		paths: sortedPaths,
		servers: [{ description: "Production", url: API_ORIGIN }],
		tags: TAGS.map(({ description, name }) => ({ description, name })),
	};
}
