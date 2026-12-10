import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";

import { BODY_LIMITS } from "./body-limits";
import { EXCLUDED_ROUTES } from "./openapi/excluded";
import { SPEC_FILE } from "./openapi/generate";
import { OPERATIONS } from "./openapi/operations";
import { UNDESCRIBED_ROUTES } from "./openapi/undescribed";
import { request } from "./renown-routes-harness";

// Every route the app registers is in exactly one place: the published
// OpenAPI document (src/openapi/operations), the excluded list
// (src/openapi/excluded.ts) or the list of routes not described yet
// (src/openapi/undescribed.ts). No list names a route the app does not have.

const { default: app } = await import("./index");

function key(method: string, path: string): string {
	return `${method.toUpperCase()} ${path}`;
}

// Middleware (app.use) is registered as method ALL; routes have a method.
const registered = new Set(
	app.routes
		.filter((route) => route.method !== "ALL")
		.map((route) => key(route.method, route.path))
);
const described = OPERATIONS.map((operation) =>
	key(operation.method, operation.path)
);
const excluded = EXCLUDED_ROUTES.map((route) => key(route.method, route.path));
const listed = [...described, ...excluded, ...UNDESCRIBED_ROUTES];

describe("OpenAPI route coverage", () => {
	test("every registered route is on a list", () => {
		const known = new Set(listed);
		const missing = [...registered].filter((route) => !known.has(route));
		expect(missing).toEqual([]);
	});

	test("the lists name only routes the app registers", () => {
		const unknown = listed.filter((route) => !registered.has(route));
		expect(unknown).toEqual([]);
	});

	test("no route is on two lists, or listed twice", () => {
		const twice = listed.filter(
			(route, index) => listed.indexOf(route) !== index
		);
		expect(twice).toEqual([]);
	});

	test("every body limit covers a registered route", () => {
		const paths = [...registered].map((route) => route.split(" ")[1] ?? "");
		const unused = BODY_LIMITS.filter(({ path }) =>
			path.endsWith("/*")
				? !paths.some((routePath) => routePath.startsWith(path.slice(0, -1)))
				: !paths.includes(path)
		).map(({ path }) => path);
		expect(unused).toEqual([]);
	});

	test("the API serves the committed document", async () => {
		const response = await request("/api/renown/openapi.json");
		expect(response.status).toBe(200);
		expect(response.headers.get("cache-control")).toContain("public");
		const committed = JSON.parse(readFileSync(SPEC_FILE, "utf8"));
		expect(await response.json()).toEqual(committed);
	});
});
