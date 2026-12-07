// The renown.tf service worker's events (/sw.js loads this file last, after
// stores.js, routes.js and answers.js). It keeps the site usable without a
// network and never keeps a visitor on an older deploy:
//
// - Each build has its own stores. A new deploy's worker takes over at once
//   (skipWaiting, clients.claim) and deletes the stores of every older one.
// - Pages and art are asked from the network first, built code and art
//   whose URL names the build come from the stores (routes.js).
// - After one visit every screen of the portal and its small art are stored,
//   so they open offline (storeShell, storeArt).
//
// The kill switch (off.js, infra/dokploy/README.md "Caching") replaces this
// worker with one that removes itself.

/* global BUILD, LEGACY_PREFIX, MEDIA, PAGES, STATIC, dropOldStores, filesOf, freshFirst, isBuilt, isMedia, isPrivate, page, routeOf, storeAll, storedFirst, trim */

/** The screens of the portal, stored after the first visit so each opens offline. */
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

/** Kept in the pages store once the shell is stored, so it is stored once a build. */
const SHELL_MARK = "/__shell-stored";

/** How many files one report of a page may name. */
const REPORT_LIMIT = 400;

/** The list of the site's small art, written at build time. */
const ART_LIST = "/offline-art.json";
/** How many pictures of that list are stored, and how many at a time. */
const ART_LIMIT = 400;
const ART_BATCH = 8;

/** Stores every screen of the portal and the built code and art it names. */
async function storeShell() {
	const pages = await caches.open(PAGES);
	if (await pages.match(SHELL_MARK)) {
		return;
	}
	const built = await caches.open(STATIC);
	const media = await caches.open(MEDIA);
	let complete = await storeAll(media, CORE);
	await Promise.all(
		SHELL.map(async (path) => {
			try {
				const response = await fetch(path, { cache: "no-cache" });
				// A redirected copy cannot be served for a page load.
				if (!response.ok || response.redirected) {
					complete = false;
					return;
				}
				await pages.put(path, response.clone());
				const html = await response.text();
				// The built code, so the page renders before it was ever opened,
				// and the art it names directly (icons, badges, the duck). Resized
				// images come in many widths, so they are stored as they are seen.
				const code = filesOf(html, /\/_next\/static\/[^"'\s)\\]+/g);
				const art = filesOf(html, /\/(?:assets|icons)\/[^"'\s)\\,]+/g);
				const done = await Promise.all([
					storeAll(built, code),
					storeAll(media, art),
				]);
				complete = complete && done.every(Boolean);
			} catch {
				// One screen that cannot be stored must not stop the others.
				complete = false;
			}
		})
	);
	// A shell that was cut short is tried again on the next visit.
	if (complete) {
		await pages.put(SHELL_MARK, new Response("1"));
	}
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
		({ files } = JSON.parse(text));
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

self.addEventListener("install", (event) => {
	// Takes over as soon as it is installed: a deploy reaches an open tab on
	// its next load, not after every tab of the site is closed. The rest of
	// the shell is stored once the page asks (storeShell), so the install is
	// quick.
	self.skipWaiting();
	event.waitUntil(caches.open(MEDIA).then((media) => storeAll(media, CORE)));
});

self.addEventListener("activate", (event) => {
	event.waitUntil(
		(async () => {
			const dropped = await dropOldStores();
			await self.clients.claim();
			// The first worker answered art from its stores before the network,
			// so a page it served may show last deploy's pictures. The page
			// reloads once, quietly (src/components/fresh-build.tsx).
			if (dropped.some((name) => name.startsWith(LEGACY_PREFIX))) {
				const pages = await self.clients.matchAll({ type: "window" });
				for (const client of pages) {
					client.postMessage({ build: BUILD, type: "replaced-legacy" });
				}
			}
		})()
	);
});

self.addEventListener("fetch", (event) => {
	const { request } = event;
	if (request.method !== "GET") {
		return;
	}
	const url = new URL(request.url);
	const route = routeOf(url, {
		mode: request.mode,
		origin: self.location.origin,
		range: request.headers.has("range"),
		rsc: Boolean(request.headers.get("RSC")),
	});
	if (route === "page") {
		event.respondWith(page(event, url));
	} else if (route === "stored") {
		event.respondWith(storedFirst(event, url, isBuilt(url) ? STATIC : MEDIA));
	} else if (route === "fresh") {
		event.respondWith(freshFirst(event, url));
	}
});

self.addEventListener("message", (event) => {
	const { data } = event;
	if (data?.type === "store" && Array.isArray(data.files)) {
		event.waitUntil(storeSeen(data.files));
	}
	if (data?.type === "art") {
		event.waitUntil(Promise.all([storeShell(), storeArt()]));
	}
});
