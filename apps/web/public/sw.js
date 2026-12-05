// The renown.tf service worker: keeps the site usable without a network.
//
// - Pages: from the network first, so a deploy shows at once. Without a
//   network the last copy of the page is served.
// - Built code: from the device first. Built files have a hash in their
//   name, so a stored copy is never out of date.
// - Art, resized images, icons and sounds: the stored copy at once,
//   refreshed in the background. The small art of every screen is stored
//   after the first visit (see app/offline-art.json), large art when it is
//   first seen. A picture that is not stored shows as an empty frame.
// - The API, sign-in and everything on other sites: never stored here. The
//   portal saves its own data, per player (see components/offline.ts).
//
// Bump VERSION to drop everything stored by an older worker.

const VERSION = "renown-v1";
const PAGES = `${VERSION}-pages`;
const STATIC = `${VERSION}-static`;
const MEDIA = `${VERSION}-media`;

/** The screens of the portal, stored at install so each opens offline. */
const SHELL = [
	"/",
	"/play",
	"/play/missions",
	"/play/expeditions",
	"/play/blitz",
	"/play/elite",
	"/expeditions",
	"/loadout",
	"/items",
	"/mann-co",
	"/contracts",
	"/event",
	"/stats",
	"/season-0",
];

/**
 * Files every screen needs that no page names in its HTML: the styles load
 * the two TF2 typefaces, the browser asks for the other two by itself.
 */
const CORE = [
	"/assets/tf2/tf2-build.ttf",
	"/assets/tf2/tf2-secondary.ttf",
	"/favicon.ico",
	"/manifest.webmanifest",
];

/** What a browser sends for a picture, so a resized one is stored as WebP. */
const PICTURE_ACCEPT =
	"image/avif,image/webp,image/apng,image/svg+xml,image/*,*/*;q=0.8";

/** How many files one report of a page may name. */
const REPORT_LIMIT = 400;

/** The list of the site's small art, written at build time. */
const ART_LIST = "/offline-art.json";
/** How many pictures of that list are stored, and how many at a time. */
const ART_LIMIT = 400;
const ART_BATCH = 8;

/** Stands in for a picture that is not stored: an empty frame, not an error. */
const EMPTY_PICTURE =
	'<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"/>';

/** Stored entries above these counts are dropped, oldest first. */
const LIMITS = { [MEDIA]: 500, [PAGES]: 40, [STATIC]: 600 };

/** How long a page may take before the stored copy is served instead. */
const PAGE_TIMEOUT_MS = 4000;

async function trim(cacheName) {
	const cache = await caches.open(cacheName);
	const keys = await cache.keys();
	const extra = keys.length - (LIMITS[cacheName] ?? Number.POSITIVE_INFINITY);
	for (const request of keys.slice(0, Math.max(0, extra))) {
		await cache.delete(request);
	}
}

/** The files a page names in its HTML that match `pattern`. */
function filesOf(html, pattern) {
	const found = new Set();
	for (const match of html.matchAll(pattern)) {
		found.add(match[0].replaceAll("&amp;", "&"));
	}
	return [...found];
}

/**
 * Stores the files that are not stored yet. One that fails is skipped.
 * Answers whether every file is stored now.
 */
async function storeAll(cache, files) {
	const stored = await Promise.all(
		files.map(async (file) => {
			try {
				if (await cache.match(file, { ignoreVary: true })) {
					return true;
				}
				const response = await fetch(file, {
					headers: file.startsWith("/_next/image")
						? { Accept: PICTURE_ACCEPT }
						: undefined,
				});
				if (response.ok && response.type === "basic") {
					await cache.put(file, response);
					return true;
				}
			} catch {
				// Stored on a later visit instead.
			}
			return false;
		})
	);
	return stored.every(Boolean);
}

async function storeShell() {
	const pages = await caches.open(PAGES);
	const built = await caches.open(STATIC);
	const media = await caches.open(MEDIA);
	await storeAll(media, CORE);
	await Promise.all(
		SHELL.map(async (path) => {
			try {
				const response = await fetch(path, { cache: "no-cache" });
				// A redirected copy cannot be served for a page load.
				if (!response.ok || response.redirected) {
					return;
				}
				await pages.put(path, response.clone());
				const html = await response.text();
				// The built code, so the page renders before it was ever opened,
				// and the art it names directly (icons, badges, the duck). Resized
				// images come in many widths, so they are stored as they are seen.
				await storeAll(built, filesOf(html, /\/_next\/static\/[^"'\s)\\]+/g));
				await storeAll(
					media,
					filesOf(html, /\/(?:assets|icons)\/[^"'\s)\\,?]+/g)
				);
			} catch {
				// One screen that cannot be stored must not stop the install.
			}
		})
	);
}

self.addEventListener("install", (event) => {
	event.waitUntil(storeShell().then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
	event.waitUntil(
		(async () => {
			const names = await caches.keys();
			await Promise.all(
				names
					.filter(
						(name) =>
							name.startsWith("renown-") && !name.startsWith(`${VERSION}-`)
					)
					.map((name) => caches.delete(name))
			);
			await self.clients.claim();
		})()
	);
});

/** Built files carry a hash in their name: a stored copy is never out of date. */
function isBuilt(url) {
	return url.pathname.startsWith("/_next/static/");
}

/** Art, sounds and icons keep their name when replaced, so they are refreshed. */
function isMedia(url) {
	return (
		url.pathname.startsWith("/_next/image") ||
		url.pathname.startsWith("/assets/") ||
		url.pathname.startsWith("/icons/") ||
		url.pathname === "/favicon.ico" ||
		url.pathname === "/manifest.webmanifest"
	);
}

/** Menu music and any request for part of a file: left to the browser. */
function isStreamed(request, url) {
	return (
		request.headers.has("range") || url.pathname.startsWith("/assets/music/")
	);
}

/** Never stored: data, sign-in, the admin screen and deploy hooks. */
function isPrivate(url) {
	return (
		url.pathname.startsWith("/api/") ||
		url.pathname.startsWith("/admin") ||
		url.pathname.startsWith("/login") ||
		url.pathname.startsWith("/success") ||
		url.pathname.startsWith("/__") ||
		url.pathname === "/sw.js"
	);
}

async function fromDeviceFirst(request) {
	const cache = await caches.open(STATIC);
	const stored = await cache.match(request, { ignoreVary: true });
	if (stored) {
		return stored;
	}
	const response = await fetch(request);
	if (response.ok && response.type === "basic") {
		await cache.put(request, response.clone());
		trim(STATIC);
	}
	return response;
}

/**
 * Without a network: another stored size of the same picture, the largest
 * there is, or the picture as it was uploaded.
 */
async function storedPicture(cache, url) {
	const source = url.searchParams.get("url");
	if (url.pathname !== "/_next/image" || !source) {
		return;
	}
	let best;
	let bestWidth = -1;
	for (const key of await cache.keys()) {
		const other = new URL(key.url);
		if (
			other.pathname !== "/_next/image" ||
			other.searchParams.get("url") !== source
		) {
			continue;
		}
		const width = Number(other.searchParams.get("w")) || 0;
		if (width > bestWidth) {
			best = key;
			bestWidth = width;
		}
	}
	if (best) {
		return cache.match(best, { ignoreVary: true });
	}
	if (source.startsWith("/") && !source.startsWith("//")) {
		return cache.match(source, { ignoreVary: true });
	}
}

async function storedThenRefresh(event, url) {
	const cache = await caches.open(MEDIA);
	const stored = await cache.match(event.request, { ignoreVary: true });
	const refresh = fetch(event.request)
		.then(async (response) => {
			if (response.ok && response.type === "basic") {
				await cache.put(event.request, response.clone());
				trim(MEDIA);
			}
			return response;
		})
		.catch(() => undefined);
	if (stored) {
		event.waitUntil(refresh);
		return stored;
	}
	const fresh = await refresh;
	if (fresh?.ok) {
		return fresh;
	}
	// No network, or the site is down behind its proxy.
	const other = await storedPicture(cache, url);
	if (other) {
		return other;
	}
	// A picture the site says it does not have keeps its own answer.
	if (
		event.request.destination === "image" &&
		(!fresh || fresh.status >= 500)
	) {
		return new Response(EMPTY_PICTURE, {
			headers: { "Cache-Control": "no-store", "Content-Type": "image/svg+xml" },
		});
	}
	return fresh ?? Response.error();
}

/** The stored copy that best stands in for a page. */
async function storedPage(url) {
	const cache = await caches.open(PAGES);
	const path = url.pathname.replace(/\/+$/, "") || "/";
	const anyCopy = { ignoreVary: true };
	return (
		(await cache.match(path, anyCopy)) ??
		(path.startsWith("/play/")
			? await cache.match("/play", anyCopy)
			: undefined) ??
		(await cache.match("/", anyCopy))
	);
}

async function page(event, url) {
	const cache = await caches.open(PAGES);
	const path = url.pathname.replace(/\/+$/, "") || "/";
	const network = fetch(event.request).then(async (response) => {
		// Only whole pages of the portal are stored, never redirects or errors.
		if (response.ok && response.type === "basic" && !response.redirected) {
			await cache.put(path, response.clone());
			trim(PAGES);
		}
		return response;
	});
	try {
		const response = await Promise.race([
			network,
			new Promise((_, reject) =>
				setTimeout(() => reject(new Error("slow")), PAGE_TIMEOUT_MS)
			),
		]);
		// The site is down behind its proxy: the stored page beats an error page.
		if (response.status >= 500) {
			return (await storedPage(url)) ?? response;
		}
		return response;
	} catch {
		const stored = await storedPage(url);
		if (stored) {
			// A slow network may still answer: keep the page fresh for next time.
			event.waitUntil(network.catch(() => undefined));
			return stored;
		}
		return network;
	}
}

self.addEventListener("fetch", (event) => {
	const { request } = event;
	if (request.method !== "GET") {
		return;
	}
	const url = new URL(request.url);
	if (url.origin !== self.location.origin || isPrivate(url)) {
		return;
	}
	// Data for client-side navigation: never stored.
	if (request.headers.get("RSC") || url.searchParams.has("_rsc")) {
		return;
	}
	// The menu music streams in parts (Range requests), which a cache cannot
	// hold, and 49 MB of it would push the art out: the browser fetches it.
	if (isStreamed(request, url)) {
		return;
	}
	if (request.mode === "navigate") {
		event.respondWith(page(event, url));
		return;
	}
	if (isBuilt(url)) {
		event.respondWith(fromDeviceFirst(request));
		return;
	}
	if (isMedia(url)) {
		event.respondWith(storedThenRefresh(event, url));
	}
});

/**
 * Stores the files a page reports as loaded. A first visit loads its art,
 * typefaces and late code before this worker controls the page, so without
 * the report they would be missing when the network goes away.
 */
async function storeSeen(files) {
	const built = [];
	const media = [];
	for (const file of files.slice(0, REPORT_LIMIT)) {
		if (typeof file !== "string") {
			continue;
		}
		let url;
		try {
			url = new URL(file, self.location.origin);
		} catch {
			continue;
		}
		if (
			url.origin !== self.location.origin ||
			isPrivate(url) ||
			url.pathname.startsWith("/assets/music/")
		) {
			continue;
		}
		const path = url.pathname + url.search;
		if (isBuilt(url)) {
			built.push(path);
		} else if (isMedia(url)) {
			media.push(path);
		}
	}
	await storeAll(await caches.open(STATIC), built);
	await storeAll(await caches.open(MEDIA), media);
	await trim(STATIC);
	await trim(MEDIA);
}

/**
 * Stores the small art of every screen, a few pictures at a time, so a screen
 * that was never opened still has its icons without a network. The list is
 * kept next to the pictures: while it has not changed, nothing is fetched.
 */
async function storeArt() {
	const cache = await caches.open(MEDIA);
	let text;
	try {
		const response = await fetch(ART_LIST, { cache: "no-cache" });
		if (!response.ok) {
			return;
		}
		text = await response.text();
	} catch {
		return;
	}
	const stored = await cache.match(ART_LIST);
	if (stored && (await stored.text()) === text) {
		return;
	}
	let files;
	try {
		files = JSON.parse(text).files;
	} catch {
		return;
	}
	if (!Array.isArray(files)) {
		return;
	}
	const pictures = files
		.filter(
			(file) =>
				typeof file === "string" &&
				(file.startsWith("/assets/") || file.startsWith("/icons/"))
		)
		.slice(0, ART_LIMIT);
	let complete = true;
	for (let from = 0; from < pictures.length; from += ART_BATCH) {
		const done = await storeAll(cache, pictures.slice(from, from + ART_BATCH));
		complete = complete && done;
	}
	// A list that was cut short is tried again on the next visit.
	if (complete) {
		await cache.put(
			ART_LIST,
			new Response(text, { headers: { "Content-Type": "application/json" } })
		);
	}
	await trim(MEDIA);
}

self.addEventListener("message", (event) => {
	const { data } = event;
	if (data?.type === "store" && Array.isArray(data.files)) {
		event.waitUntil(storeSeen(data.files));
	}
	if (data?.type === "art") {
		event.waitUntil(storeArt());
	}
});
