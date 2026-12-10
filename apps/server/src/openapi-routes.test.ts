import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";

import { BODY_LIMITS } from "./body-limits";
import { EXCLUDED_ROUTES } from "./openapi/excluded";
import { SPEC_FILE } from "./openapi/generate";
import { OPERATIONS } from "./openapi/operations";
import { request } from "./renown-routes-harness";

// Every route the app registers is either in the published OpenAPI document
// (src/openapi/operations) or on the excluded list (src/openapi/excluded.ts),
// never both, and neither list names a route the app does not have.

const { default: app } = await import("./index");

type RouteKey = `${string} ${string}`;

function key(method: string, path: string): RouteKey {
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

describe("OpenAPI route coverage", () => {
	test("every registered route is described or excluded", () => {
		const listed = new Set([...described, ...excluded]);
		const missing = [...registered].filter((route) => !listed.has(route));
		expect(missing).toEqual([]);
	});

	test("the lists name only routes the app registers", () => {
		const unknown = [...described, ...excluded].filter(
			(route) => !registered.has(route)
		);
		expect(unknown).toEqual([]);
	});

	test("no route is both described and excluded, or listed twice", () => {
		const all = [...described, ...excluded];
		const twice = all.filter((route, index) => all.indexOf(route) !== index);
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
