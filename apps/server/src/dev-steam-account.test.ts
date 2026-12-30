import { describe, expect, test } from "bun:test";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

// The dev Steam account (tools/dev-steam-account.ts) is for a local dev stack
// only: it runs with its dev flag on a MongoDB on this machine, and nothing
// that goes into a production build knows of it.

const ROOT = join(import.meta.dir, "..", "..", "..");

// tools/ is outside this package's TypeScript project, so it is loaded by
// path rather than imported.
const guard = (await import(join(ROOT, "tools", "dev-steam-guard.ts"))) as {
	DEV_STEAM_ID: string;
	devSteamId: (number: number) => string;
	devSteamRefusal: (env: Record<string, string | undefined>) => string | null;
};
const { DEV_STEAM_ID, devSteamId, devSteamRefusal } = guard;
const LOCAL = "mongodb://127.0.0.1:27017/renown-dev";
const SOURCE = /\.(ts|tsx|mjs|js)$/;

function files(dir: string): string[] {
	return readdirSync(dir).flatMap((name) => {
		const path = join(dir, name);
		if (
			name === "node_modules" ||
			name.startsWith(".next") ||
			name === "dist"
		) {
			return [];
		}
		if (statSync(path).isDirectory()) {
			return files(path);
		}
		return SOURCE.test(name) ? [path] : [];
	});
}

describe("dev Steam account", () => {
	test("runs only with the dev flag, outside production, on a local MongoDB", () => {
		expect(devSteamRefusal({ DATABASE_URL: LOCAL })).toContain(
			"RENOWN_DEV_STEAM"
		);
		expect(
			devSteamRefusal({
				DATABASE_URL: LOCAL,
				NODE_ENV: "production",
				RENOWN_DEV_STEAM: "1",
			})
		).toContain("production");
		expect(
			devSteamRefusal({
				DATABASE_URL: "mongodb+srv://renown.example.net/renown",
				RENOWN_DEV_STEAM: "1",
			})
		).toContain("this machine");
		expect(
			devSteamRefusal({
				DATABASE_URL: LOCAL,
				NODE_ENV: "development",
				RENOWN_DEV_STEAM: "1",
			})
		).toBeNull();
	});

	test("every made-up account has its own Steam ID, below Steam's first one", () => {
		expect(devSteamId(0)).toBe(DEV_STEAM_ID);
		const ids = [1, 2, 999].map(devSteamId);
		expect(new Set(ids).size).toBe(3);
		for (const id of ids) {
			expect(id).toMatch(/^7656119\d{10}$/);
			expect(BigInt(id) < BigInt(DEV_STEAM_ID)).toBe(true);
		}
		expect(() => devSteamId(-1)).toThrow();
		expect(() => devSteamId(1000)).toThrow();
	});

	test("the API bundle is built from src/index.ts alone", () => {
		const config = readFileSync(
			join(ROOT, "apps", "server", "tsdown.config.ts"),
			"utf8"
		);
		expect(config).toContain('entry: "./src/index.ts"');
	});

	test("no source of the API, the site or the auth package knows the dev account", () => {
		const shipped = [
			join(ROOT, "apps", "server", "src"),
			join(ROOT, "apps", "web", "src"),
			join(ROOT, "packages", "auth", "src"),
			join(ROOT, "packages", "game-data", "src"),
		].flatMap(files);
		const knowing = shipped.filter((path) => {
			if (path === import.meta.path) {
				return false;
			}
			const text = readFileSync(path, "utf8");
			return text.includes(DEV_STEAM_ID) || text.includes("dev-steam");
		});
		expect(knowing).toEqual([]);
	});
});
