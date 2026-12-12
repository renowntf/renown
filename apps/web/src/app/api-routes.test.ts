import { beforeAll, describe, expect, test } from "bun:test";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

let TRADING_LIVE: boolean;

beforeAll(async () => {
	// The web env needs an API address to load (use-trades reads it).
	process.env.NEXT_PUBLIC_SERVER_URL = "http://localhost:8787";
	({ TRADING_LIVE } = await import("../components/use-trades"));
}, 30_000);

// Every /api/renown/<area> the site asks for must be a route the API has: a
// call to a missing one is a 404 on the live site (the lobby asked for
// /api/renown/trades on every visit). The check is on the first part of each
// path, read from the source of both apps.
const WEB_SRC = join(import.meta.dir, "..");
const SERVER_SRC = join(import.meta.dir, "..", "..", "..", "server", "src");
const API_AREA = /\/api\/renown\/([a-z][a-z0-9-]*)/g;
const CODE_FILE = /\.tsx?$/;
const TEST_FILE = /\.test\.tsx?$/;

function codeFiles(dir: string): string[] {
	return readdirSync(dir).flatMap((name) => {
		const path = join(dir, name);
		if (statSync(path).isDirectory()) {
			return codeFiles(path);
		}
		return CODE_FILE.test(name) && !TEST_FILE.test(name) ? [path] : [];
	});
}

function apiAreas(dir: string): Map<string, string[]> {
	const areas = new Map<string, string[]>();
	for (const path of codeFiles(dir)) {
		for (const match of readFileSync(path, "utf8").matchAll(API_AREA)) {
			const area = match[1] ?? "";
			const files = areas.get(area) ?? [];
			if (!files.includes(path)) {
				files.push(path);
			}
			areas.set(area, files);
		}
	}
	return areas;
}

describe("site API calls", () => {
	const site = apiAreas(WEB_SRC);
	const server = apiAreas(SERVER_SRC);

	test("both apps were read", () => {
		expect(site.size).toBeGreaterThan(10);
		expect(server.size).toBeGreaterThan(10);
	});

	test("every API area the site calls is a route on the server", () => {
		const missing = [...site.keys()]
			.filter((area) => !server.has(area))
			// Trading is switched off (use-trades.ts): its calls never run.
			.filter((area) => TRADING_LIVE || area !== "trades")
			.map((area) => `${area}: ${site.get(area)?.join(", ")}`);
		expect(missing).toEqual([]);
	});

	test("trading is switched on only together with its server route", () => {
		expect(TRADING_LIVE).toBe(server.has("trades"));
	});
});
