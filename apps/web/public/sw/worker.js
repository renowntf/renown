// The renown.tf service worker's events (/sw.js loads this file last, after
// stores.js, routes.js, answers.js and push.js). It keeps the site usable without a
// network and never keeps a visitor on an older deploy:
//
// - Each build has its own stores (stores.js). A new deploy's worker takes
//   over at once (skipWaiting, clients.claim) and deletes every other store.
//   An open page is not reloaded for it: the page moves to the new build on
//   its next change of screen (src/lib/build-watch.ts).
// - Pages and art are asked from the network first, built code and art
//   whose URL names the build come from the stores (routes.js).
// - After one visit every screen of the portal and its small art are stored,
//   so they open offline (storeShell, storeArt), unless the visitor saves data
//   or has a slow connection (sparesData).
//
// The kill switch (off.js, infra/dokploy/README.md "Caching") replaces this
// worker with one that removes itself.

/* global BUILD, CORE, MEDIA, PAGES, STATIC, dropOldStores, filesOf, freshFirst, isBuilt, isMedia, isPrivate, page, routeOf, storeAll, storedFirst, trim */

/** The screens of the portal, stored after the first visit so each opens
 * offline. Never an old address that redirects: its copy cannot be stored, so
 * the shell would never be complete and every visit would fetch it all again. */
const SHELL = [
	"/",
	"/play",
	"/play/missions",
	"/play/expeditions",
	"/play/blitz",
	"/play/elite",
	"/loadout",
	"/items",
	"/mann-co",
	"/contracts",
	"/event",
	"/season-0",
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

/** Any art a page names, in its tags or in the data for its code. */
const ART = /\/(?:assets|icons)\/[^"'\s)\\,]+/g;
/** A page's scripts, with the data its code starts from. */
const SCRIPTS = /<script\b[^>]*>[\s\S]*?<\/script>/g;
/** The folders of map pictures and backgrounds, up to 3 MB each. */
const LARGE_ART = /^\/assets\/(?:maps|art|tf2\/(?:art|menu))\//;

/** Connections on which only what the visitor opens is stored. */
const SLOW_CONNECTIONS = ["slow-2g", "2g", "3g"];

/**
 * Whether the visitor asked to save data or has a slow connection. A browser
 * that does not say (Safari, Firefox) counts as a good one.
 */
function sparesData() {
	const connection = self.navigator?.connection;
	return (
		connection?.saveData === true ||
		SLOW_CONNECTIONS.includes(connection?.effectiveType)
	);
}

/**
 * The art of a page to store: what its tags show, and the small art its data
 * names. The data also names the full-size original of every picture that is
 * only ever shown resized: with the map pictures that was 24 MB (#781).
 */
function artOf(html) {
	return [
		...filesOf(html.replace(SCRIPTS, ""), ART),
		...filesOf(html, ART).filter((file) => !LARGE_ART.test(file)),
	];
}

/** Stores every screen of the portal and the built code and art it names. */
async function storeShell() {
	const pages = await caches.open(PAGES);
	if (await pages.match(SHELL_MARK)) {
		return;
	}
	const built = await caches.open(STATIC);
	const media = await caches.open(MEDIA);
	let complete = await storeAll(media, CORE);
	// Most screens name the same files, so they are gathered first and each is
	// fetched once.
	const code = new Set();
	const art = new Set();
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
				for (const file of filesOf(html, /\/_next\/static\/[^"'\s)\\]+/g)) {
					code.add(file);
				}
				for (const file of artOf(html)) {
					art.add(file);
				}
			} catch {
				// One screen that cannot be stored must not stop the others.
				complete = false;
			}
		})
	);
	const done = await Promise.all([
		storeAll(built, [...code]),
		storeAll(media, [...art]),
	]);
	complete = complete && done.every(Boolean);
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
	// Every other build's stores go, then this worker takes over the open
	// pages without reloading them.
	event.waitUntil(dropOldStores().then(() => self.clients.claim()));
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
	// Only pages of this build. A page of a newer deploy that this worker
	// still controls is handed to the new worker soon; storing files for it
	// here would only keep the new worker waiting to take over.
	if (data?.build !== BUILD) {
		return;
	}
	if (data.type === "store" && Array.isArray(data.files)) {
		event.waitUntil(storeSeen(data.files));
	}
	// Every page asks, so what is skipped here is stored on a later visit.
	if (data.type === "art" && !sparesData()) {
		event.waitUntil(Promise.all([storeShell(), storeArt()]));
	}
});
