import { beforeEach, describe, expect, test } from "bun:test";

import {
	COMMUNITY_REDIRECTS,
	LOCKER_REDIRECTS,
	MATCH_REDIRECTS,
	PICK_REDIRECTS,
	PLAY_REDIRECTS,
} from "./old-addresses";
import { loadWorker } from "./sw-load";

// The whole service worker (public/sw/), loaded as /sw.js loads it for build
// "b", with a browser's stores and network stood in for.

const ORIGIN = "https://renown.tf";
const FILES = ["stores.js", "routes.js", "answers.js", "worker.js"] as const;

type Listener = (event: unknown) => void;

/** A stored answer: enough of a Response for the worker. */
interface Answer {
	arrayBuffer: () => Promise<ArrayBuffer>;
	body: string;
	clone: () => Answer;
	ok: boolean;
	redirected: boolean;
	status: number;
	text: () => Promise<string>;
	type: string;
}

function answer(body: string, status = 200): Answer {
	const made: Answer = {
		arrayBuffer: () =>
			Promise.resolve(new TextEncoder().encode(body).buffer as ArrayBuffer),
		body,
		clone: () => answer(body, status),
		ok: status >= 200 && status < 300,
		redirected: false,
		status,
		text: () => Promise.resolve(body),
		type: "basic",
	};
	return made;
}

/** The URL a cache key or a request stands for. */
function urlOf(key: unknown): URL {
	const raw = typeof key === "string" ? key : (key as { url: string }).url;
	return new URL(raw, ORIGIN);
}

/** CacheStorage in memory. */
function memoryCaches() {
	const stores = new Map<string, Map<string, Answer>>();
	const find = (
		entries: Map<string, Answer>,
		key: unknown,
		ignoreSearch = false
	) => {
		const wanted = urlOf(key);
		if (!ignoreSearch) {
			return entries.get(wanted.href);
		}
		for (const [url, stored] of entries) {
			if (new URL(url).pathname === wanted.pathname) {
				return stored;
			}
		}
	};
	const open = (name: string) => {
		const entries = stores.get(name) ?? new Map<string, Answer>();
		stores.set(name, entries);
		return Promise.resolve({
			delete: (key: unknown) =>
				Promise.resolve(entries.delete(urlOf(key).href)),
			keys: () => Promise.resolve([...entries.keys()].map((url) => ({ url }))),
			match: (key: unknown, options?: { ignoreSearch?: boolean }) =>
				Promise.resolve(find(entries, key, options?.ignoreSearch)),
			put: (key: unknown, value: Answer) => {
				entries.set(urlOf(key).href, value);
				return Promise.resolve();
			},
		});
	};
	return {
		delete: (name: string) => Promise.resolve(stores.delete(name)),
		keys: () => Promise.resolve([...stores.keys()]),
		open,
		stores,
	};
}

let caches: ReturnType<typeof memoryCaches>;
let listeners: Map<string, Listener>;
let fetched: { cache: string; url: string }[];
/** Answers the network gives instead of "<path> new", by path, used up in order. */
let bodies: Map<string, string[]>;
/** Answers that are still on their way, by path. */
let late: Map<string, Promise<Answer>>;
/** The worker's timers: a test lets them go off itself. */
let timers: (() => void)[];
let online: boolean;
let claimed: boolean;

/** The network: every same-site file answers "<path> new". */
function fakeFetch(input: unknown, init?: { cache?: string }) {
	const request = input as { cache?: string; url?: string };
	const url = urlOf(input);
	fetched.push({
		cache: init?.cache ?? request.cache ?? "default",
		url: url.pathname + url.search,
	});
	const coming = late.get(url.pathname);
	if (coming) {
		return coming;
	}
	const body = bodies.get(url.pathname)?.shift() ?? `${url.pathname} new`;
	return online
		? Promise.resolve(answer(body))
		: Promise.reject(new TypeError("Failed to fetch"));
}

function startWorker(
	build: string,
	connection?: { effectiveType?: string; saveData?: boolean }
) {
	listeners = new Map();
	const self = {
		RENOWN_BUILD: build,
		addEventListener: (type: string, listener: Listener) => {
			listeners.set(type, listener);
		},
		clients: {
			claim: () => {
				claimed = true;
				return Promise.resolve();
			},
		},
		location: { origin: ORIGIN },
		navigator: { connection },
		skipWaiting: () => undefined,
	};
	return loadWorker<{
		MEDIA: string;
		PAGES: string;
		SHELL: string[];
		STATIC: string;
		trim: (name: string) => Promise<void>;
	}>(
		FILES,
		{
			caches,
			fetch: fakeFetch,
			self,
			setTimeout: (run: () => void) => timers.push(run),
		},
		["MEDIA", "PAGES", "SHELL", "STATIC", "trim"]
	);
}

/** Fires a worker event and waits for what it asked to wait for. */
async function fire(type: string, fields: Record<string, unknown> = {}) {
	const pending: Promise<unknown>[] = [];
	let answered: Promise<Answer> | undefined;
	listeners.get(type)?.({
		...fields,
		respondWith: (value: Promise<Answer>) => {
			answered = value;
		},
		waitUntil: (work: Promise<unknown>) => {
			pending.push(work);
		},
	});
	await Promise.all(pending);
	return answered ? await answered : undefined;
}

function fetchEvent(pathAndQuery: string) {
	return {
		request: new Request(new URL(pathAndQuery, ORIGIN), {
			headers: {},
		}),
	};
}

/** A visit to a page, as the browser asks for it. */
function visit(path: string) {
	return fire("fetch", {
		request: {
			cache: "default",
			headers: new Headers(),
			method: "GET",
			mode: "navigate",
			url: `${ORIGIN}${path}`,
		},
	});
}

/** A visit whose page takes longer than the worker waits, then comes. */
async function slowVisit(path: string) {
	let arrive: (page: Answer) => void = () => undefined;
	late.set(
		urlOf(path).pathname,
		new Promise((resolve) => {
			arrive = resolve;
		})
	);
	const shown = visit(path);
	for (const run of timers.splice(0)) {
		run();
	}
	// Long enough for the worker to take a stored copy, if it wants one.
	await new Promise((resolve) => setTimeout(resolve, 5));
	arrive(answer(`${path} late`));
	return (await shown)?.body;
}

beforeEach(() => {
	caches = memoryCaches();
	fetched = [];
	bodies = new Map();
	late = new Map();
	timers = [];
	online = true;
	claimed = false;
});

describe("the worker's stores", () => {
	test("are named after the build", () => {
		const { MEDIA, PAGES, STATIC } = startWorker("b");
		expect({ MEDIA, PAGES, STATIC }).toEqual({
			MEDIA: "renown-b-media",
			PAGES: "renown-b-pages",
			STATIC: "renown-b-static",
		});
		expect(startWorker("c").MEDIA).toBe("renown-c-media");
	});

	test("install stores the core files in this build's store, asked past the browser cache", async () => {
		startWorker("b");
		await fire("install");
		expect(await caches.keys()).toEqual(["renown-b-media"]);
		expect(caches.stores.get("renown-b-media")?.size).toBe(4);
		expect(fetched.every((file) => file.cache === "no-cache")).toBe(true);
	});

	test("activate deletes every store that is not this build's, then takes over", async () => {
		for (const name of [
			"renown-v1-pages",
			"renown-v1-static",
			"renown-v1-media",
			"renown-a-media",
			"renown-a-pages",
			"renown-b-media",
			"workbox-precache",
		]) {
			caches.stores.set(name, new Map());
		}
		startWorker("b");
		await fire("activate");
		expect(await caches.keys()).toEqual(["renown-b-media"]);
		expect(claimed).toBe(true);
	});
});

describe("the shell for offline use", () => {
	test("names no old address: a redirected page cannot be stored", () => {
		const old = [
			...LOCKER_REDIRECTS,
			...COMMUNITY_REDIRECTS,
			...PLAY_REDIRECTS,
			...MATCH_REDIRECTS,
			...PICK_REDIRECTS,
		].map((rule) => rule.source);
		const { SHELL } = startWorker("b");
		expect(SHELL).toContain("/play/expeditions");
		expect(SHELL.filter((path) => old.includes(path))).toEqual([]);
	});

	test("is fetched once a build, not on every visit", async () => {
		const { PAGES, SHELL } = startWorker("b");
		const visit = () => fire("message", { data: { build: "b", type: "art" } });
		await visit();
		const pages = caches.stores.get(PAGES);
		for (const path of SHELL) {
			expect(pages?.has(`${ORIGIN}${path}`)).toBe(true);
		}
		fetched = [];
		await visit();
		expect(fetched.map((file) => file.url)).toEqual(["/offline-art.json"]);
	});

	test("a file that many screens name is fetched once", async () => {
		const { SHELL, STATIC } = startWorker("b");
		const script = "/_next/static/chunks/shared-1.js";
		const icon = "/assets/renown/items/banner.webp";
		for (const path of SHELL) {
			bodies.set(path, [
				`<script src="${script}"></script><img src="${icon}">`,
			]);
		}
		await fire("message", { data: { build: "b", type: "art" } });
		const urls = fetched.map((file) => file.url);
		expect(urls.filter((url) => url === script)).toHaveLength(1);
		expect(urls.filter((url) => url === icon)).toHaveLength(1);
		expect(caches.stores.get(STATIC)?.has(`${ORIGIN}${script}`)).toBe(true);
	});

	test("a map picture that only a page's data names is not fetched; its small art is", async () => {
		startWorker("b");
		const shown = "/assets/tf2/art/red-teleporter.webp";
		const medal = "/assets/renown/medals/tank-buster.webp";
		const code = "/_next/static/chunks/map-1.js";
		const data = JSON.stringify({
			art: [
				"/assets/maps/mvm_coaltown.png",
				"/assets/art/badlands.webp",
				"/assets/tf2/menu/tough-break.webp",
				medal,
			],
			code,
		});
		bodies.set("/season-0", [
			`<img src="${shown}"><script>self.__next_f.push([1,${JSON.stringify(data)}])</script>`,
		]);
		await fire("message", { data: { build: "b", type: "art" } });
		const urls = fetched.map((file) => file.url);
		expect(urls).toContain(shown);
		expect(urls).toContain(medal);
		expect(urls).toContain(code);
		expect(
			urls.filter((url) => /^\/assets\/(?:maps|art|tf2\/menu)\//.test(url))
		).toEqual([]);
	});

	test("waits for a better connection when data is saved or the network is slow", async () => {
		const ask = () => fire("message", { data: { build: "b", type: "art" } });
		for (const connection of [
			{ effectiveType: "4g", saveData: true },
			{ effectiveType: "slow-2g" },
			{ effectiveType: "2g" },
			{ effectiveType: "3g", saveData: false },
		]) {
			startWorker("b", connection);
			await ask();
			expect(fetched).toEqual([]);
		}
		// What the visitor opened is still stored.
		const map = "/assets/maps/seen.webp";
		const { MEDIA, PAGES } = startWorker("b", { saveData: true });
		await fire("message", {
			data: { build: "b", files: [map], type: "store" },
		});
		expect(caches.stores.get(MEDIA)?.has(`${ORIGIN}${map}`)).toBe(true);
		startWorker("b", { effectiveType: "4g", saveData: false });
		await ask();
		expect(caches.stores.get(PAGES)?.has(`${ORIGIN}/play`)).toBe(true);
	});
});

describe("answers", () => {
	test("art that keeps its name is asked again, past the browser cache", async () => {
		startWorker("b");
		const event = fetchEvent("/assets/renown/models/soldier.glb");
		const response = await fire("fetch", event);
		expect(response?.body).toBe("/assets/renown/models/soldier.glb new");
		expect(fetched).toEqual([
			{ cache: "no-cache", url: "/assets/renown/models/soldier.glb" },
		]);
		const stored = caches.stores.get("renown-b-media");
		expect(stored?.has(`${ORIGIN}/assets/renown/models/soldier.glb`)).toBe(
			true
		);
	});

	test("without a network the stored copy stands in", async () => {
		startWorker("b");
		await fire("fetch", fetchEvent("/icons/favicon-196.png"));
		online = false;
		const response = await fire("fetch", fetchEvent("/icons/favicon-196.png"));
		expect(response?.body).toBe("/icons/favicon-196.png new");
	});

	test("an older build's copy is never served: its store is gone", async () => {
		startWorker("a");
		await fire("fetch", fetchEvent("/icons/favicon-196.png"));
		expect(caches.stores.has("renown-a-media")).toBe(true);
		startWorker("b");
		await fire("activate");
		expect(caches.stores.has("renown-a-media")).toBe(false);
		const response = await fire("fetch", fetchEvent("/icons/favicon-196.png"));
		expect(response?.body).toBe("/icons/favicon-196.png new");
		expect(fetched.at(-1)?.cache).toBe("no-cache");
	});

	test("only pages of its own build ask it to store files", async () => {
		startWorker("a");
		await fire("message", { data: { build: "b", type: "art" } });
		await fire("message", {
			data: { build: "b", files: ["/icons/favicon-196.png"], type: "store" },
		});
		expect(fetched).toEqual([]);
		await fire("message", {
			data: { build: "a", files: ["/icons/favicon-196.png"], type: "store" },
		});
		expect(fetched.map((file) => file.url)).toEqual(["/icons/favicon-196.png"]);
	});

	test("a full media store drops its oldest art but keeps the core files", async () => {
		const { MEDIA, trim } = startWorker("b");
		await fire("install");
		const media = caches.stores.get(MEDIA);
		for (let i = 0; i < 600; i += 1) {
			media?.set(`${ORIGIN}/assets/art-${i}.webp`, answer(`art ${i}`));
		}
		await trim(MEDIA);
		const left = [...(media?.keys() ?? [])];
		expect(left).toHaveLength(500);
		expect(left).toContain(`${ORIGIN}/assets/tf2/tf2-build-latin.woff2`);
		expect(left).toContain(`${ORIGIN}/assets/tf2/tf2-secondary-latin.woff2`);
		expect(left).not.toContain(`${ORIGIN}/assets/art-103.webp`);
		expect(left).toContain(`${ORIGIN}/assets/art-104.webp`);
	});

	test("an empty built file is asked once more, past the browser cache, and never stored", async () => {
		startWorker("b");
		const css = "/_next/static/chunks/e3b16199.css";
		bodies.set(css, ["", ""]);
		const response = await fire("fetch", fetchEvent(css));
		expect(response?.body).toBe("");
		expect(fetched.map((file) => file.cache)).toEqual(["default", "reload"]);
		expect(caches.stores.get("renown-b-static")?.has(`${ORIGIN}${css}`)).toBe(
			false
		);
		const next = await fire("fetch", fetchEvent(css));
		expect(next?.body).toBe(`${css} new`);
		expect(caches.stores.get("renown-b-static")?.has(`${ORIGIN}${css}`)).toBe(
			true
		);
	});

	test("an empty built file stored before is dropped and fetched again", async () => {
		startWorker("b");
		const js = "/_next/static/chunks/af907c0b.js";
		const store = new Map([[`${ORIGIN}${js}`, answer("")]]);
		caches.stores.set("renown-b-static", store);
		const response = await fire("fetch", fetchEvent(js));
		expect(response?.body).toBe(`${js} new`);
		expect(store.get(`${ORIGIN}${js}`)?.body).toBe(`${js} new`);
	});

	test("built files a page names that come back empty are not stored for offline", async () => {
		startWorker("b");
		const css = "/_next/static/css/60cce002.css";
		bodies.set(css, [""]);
		await fire("message", {
			data: { build: "b", files: [css], type: "store" },
		});
		expect(fetched.map((file) => file.url)).toEqual([css]);
		expect(caches.stores.get("renown-b-static")?.has(`${ORIGIN}${css}`)).toBe(
			false
		);
	});
});

describe("a page", () => {
	test("that is slow shows its own stored copy", async () => {
		startWorker("b");
		await visit("/records/run-1");
		expect(await slowVisit("/records/run-1")).toBe("/records/run-1 new");
	});

	test("that is slow and was never stored is waited for, not the home page", async () => {
		startWorker("b");
		await visit("/");
		expect(await slowVisit("/records/run-1")).toBe("/records/run-1 late");
	});

	test("is stored per link only where the link changes it (#1156)", async () => {
		startWorker("b");
		await visit("/report?error=1");
		await visit("/play?from=mail");
		expect(await slowVisit("/report?error=2")).toBe("/report?error=2 late");
		expect([...(caches.stores.get("renown-b-pages")?.keys() ?? [])]).toEqual(
			["/report?error=1", "/play", "/report?error=2"].map((at) => ORIGIN + at)
		);
	});

	test("that was never stored is the home page without a network", async () => {
		startWorker("b");
		await visit("/");
		online = false;
		expect((await visit("/records/run-1"))?.body).toBe("/ new");
	});
});
