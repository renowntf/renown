import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import path from "node:path";

// The service worker's plain-script files (public/sw/), run here as the
// worker runs them: as scripts with the worker's globals.

const SW = path.join(import.meta.dir, "../../public/sw");

type Route = "fresh" | "page" | "skip" | "stored";
type RouteOf = (
	url: URL,
	request: { mode: string; origin: string; range: boolean; rsc: boolean }
) => Route;

function load<T>(
	file: string,
	globals: Record<string, unknown>,
	name: string
): T {
	const source = readFileSync(path.join(SW, file), "utf8");
	const names = Object.keys(globals);
	const run = new Function(...names, `${source}\nreturn ${name};`);
	return run(...names.map((key) => globals[key])) as T;
}

const routeOf = load<RouteOf>("routes.js", {}, "routeOf");
const ORIGIN = "https://renown.tf";

function route(
	pathOrUrl: string,
	request: Partial<{ mode: string; range: boolean; rsc: boolean }> = {}
): Route {
	return routeOf(new URL(pathOrUrl, ORIGIN), {
		mode: "no-cors",
		origin: ORIGIN,
		range: false,
		rsc: false,
		...request,
	});
}

describe("routeOf", () => {
	test("pages come from the network first", () => {
		expect(route("/", { mode: "navigate" })).toBe("page");
		expect(route("/play/missions", { mode: "navigate" })).toBe("page");
	});

	test("built code and files that name the build come from the stores", () => {
		expect(route("/_next/static/chunks/app-1a2b.js")).toBe("stored");
		expect(route("/icons/favicon-196.png?v=mx1")).toBe("stored");
		expect(route("/assets/renown/models/soldier.glb?v=mx1")).toBe("stored");
	});

	test("art, models, icons, the favicon and the manifest are asked fresh", () => {
		expect(route("/assets/renown/models/soldier.glb")).toBe("fresh");
		expect(route("/assets/tf2/tf2-build.ttf")).toBe("fresh");
		expect(route("/icons/favicon-196.png")).toBe("fresh");
		expect(route("/favicon.ico?favicon.0b3bf435.ico")).toBe("fresh");
		expect(route("/manifest.webmanifest")).toBe("fresh");
		// A resized picture's "v" is not the build's: Next's own cache key.
		expect(route("/_next/image?url=%2Fassets%2Fa.png&w=64&q=75&v=x")).toBe(
			"fresh"
		);
	});

	test("never stored: data, sign-in, the worker, the build check, other sites", () => {
		for (const skipped of [
			"/api/renown/party",
			"/admin",
			"/login",
			"/success?checkout=1",
			"/__nextjs_original-stack-frame",
			"/sw.js",
			"/sw/worker.js?v=mx1",
			"/version.json",
			"https://api.renown.tf/api/renown/party",
			"https://data.amajor.ai/js/script.js",
		]) {
			expect(route(skipped)).toBe("skip");
			expect(route(skipped, { mode: "navigate" })).toBe("skip");
		}
	});

	test("navigation data, streamed music and parts of files go to the browser", () => {
		expect(route("/play", { rsc: true })).toBe("skip");
		expect(route("/play?_rsc=1x2y")).toBe("skip");
		expect(route("/assets/music/track.mp3")).toBe("skip");
		expect(route("/assets/renown/models/soldier.glb", { range: true })).toBe(
			"skip"
		);
	});

	test("anything else is left alone", () => {
		expect(route("/robots.txt")).toBe("skip");
		expect(route("/offline-art.json")).toBe("skip");
	});
});

describe("dropOldStores", () => {
	test("deletes the stores of older builds and the first worker's, keeps its own", async () => {
		const names = new Set([
			"renown-v1-pages",
			"renown-v1-media",
			"renown-old1-static",
			"renown-mx1-pages",
			"renown-mx1-media",
			"someone-else",
		]);
		const caches = {
			delete: async (name: string) => names.delete(name),
			keys: async () => [...names],
		};
		const drop = load<() => Promise<string[]>>(
			"stores.js",
			{ caches, self: { RENOWN_BUILD: "mx1" } },
			"dropOldStores"
		);
		const dropped = await drop();
		expect(dropped.sort()).toEqual([
			"renown-old1-static",
			"renown-v1-media",
			"renown-v1-pages",
		]);
		expect([...names].sort()).toEqual([
			"renown-mx1-media",
			"renown-mx1-pages",
			"someone-else",
		]);
	});
});
