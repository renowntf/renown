// How the service worker answers a request (/sw.js loads this file after
// stores.js and routes.js, which picks one of these for each request):
//
// - storedFirst: built code (/_next/static) and files whose URL names the
//   build (?v=<id>). The same URL never changes, so a stored copy is never
//   out of date.
// - freshFirst: art, icons and anything else that keeps its name when a
//   deploy replaces it. Asked again every time (a 304 when unchanged); the
//   stored copy only stands in without a network, or when it is slow.
// - page: a page from the network. Its own stored copy when that is slow,
//   and without a network also the home page's.

/* global MEDIA, PAGES, isEmptyBuilt, isResized, trim */
/* exported freshFirst, page, storedFirst */

/** How long a file may take before its stored copy is served instead. */
const FILE_TIMEOUT_MS = 3000;
/** How long a page may take before its stored copy is served instead. */
const PAGE_TIMEOUT_MS = 4000;

/** Slashes at the end of a path. */
const TRAILING_SLASHES = /\/+$/;

/**
 * Pages whose HTML holds what their address asks for after the "?": the error
 * or match a report is about, the role to apply for.
 */
const ASKED_PAGES = ["/report", "/apply"];

/**
 * The key a page is stored under: its path, "/" for the home page. A page of
 * ASKED_PAGES is stored under its whole address, so that one link never shows
 * the page of another.
 */
function pagePath(url) {
	const path = url.pathname.replace(TRAILING_SLASHES, "") || "/";
	return ASKED_PAGES.includes(path) ? path + url.search : path;
}

/** Stands in for a picture that is not stored: an empty frame, not an error. */
const EMPTY_PICTURE =
	'<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"/>';

/** The answer, or a rejection once `ms` have gone by. */
function inTime(answer, ms) {
	return Promise.race([
		answer,
		new Promise((_, reject) => setTimeout(() => reject(new Error("slow")), ms)),
	]);
}

/**
 * Fetches and, when it is a whole same-site answer, keeps a copy. A built
 * file that came back empty is never kept (isEmptyBuilt).
 */
function fetchAndStore(event, request, cacheName, key = event.request) {
	return fetch(request).then(async (response) => {
		if (
			response.ok &&
			response.type === "basic" &&
			!response.redirected &&
			!(await isEmptyBuilt(request, response))
		) {
			const cache = await caches.open(cacheName);
			await cache.put(key, response.clone());
			trim(cacheName);
		}
		return response;
	});
}

/**
 * Without a network: another stored size of the same picture, the largest
 * there is, or the picture as it was uploaded.
 */
async function storedPicture(cache, url) {
	const source = url.searchParams.get("url");
	if (!(isResized(url.pathname) && source)) {
		return;
	}
	let best;
	let bestWidth = -1;
	for (const key of await cache.keys()) {
		const other = new URL(key.url);
		if (
			!isResized(other.pathname) ||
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
		return cache.match(source, { ignoreSearch: true, ignoreVary: true });
	}
}

/**
 * The best stored stand-in for a file: its own copy, the same file of
 * another build, or another size of the same picture.
 */
async function storedCopy(cacheName, request, url) {
	const cache = await caches.open(cacheName);
	return (
		(await cache.match(request, { ignoreVary: true })) ??
		(await cache.match(request, { ignoreSearch: true, ignoreVary: true })) ??
		(await storedPicture(cache, url))
	);
}

/** What answers when neither the network nor the stores have the file. */
function noFile(request, fresh) {
	// A picture the site says it does not have keeps its own answer.
	if (request.destination === "image" && (!fresh || fresh.status >= 500)) {
		return new Response(EMPTY_PICTURE, {
			headers: { "Cache-Control": "no-store", "Content-Type": "image/svg+xml" },
		});
	}
	return fresh ?? Response.error();
}

async function storedFirst(event, url, cacheName) {
	const cache = await caches.open(cacheName);
	const stored = await cache.match(event.request, { ignoreVary: true });
	if (stored && !(await isEmptyBuilt(event.request, stored))) {
		return stored;
	}
	if (stored) {
		// An empty copy a worker stored before this check: asked again.
		await cache.delete(event.request);
	}
	let fresh;
	try {
		fresh = await fetchAndStore(event, event.request, cacheName);
		if (fresh.ok && (await isEmptyBuilt(event.request, fresh))) {
			// The browser cache may hold the empty answer too: once more, past it.
			fresh = await fetchAndStore(
				event,
				new Request(event.request, { cache: "reload" }),
				cacheName,
				event.request
			);
		}
		if (fresh.ok) {
			return fresh;
		}
	} catch {
		// No network: an older build's copy beats nothing.
	}
	if (!fresh || fresh.status >= 500) {
		const other = await storedCopy(cacheName, event.request, url);
		if (other) {
			return other;
		}
	}
	return noFile(event.request, fresh);
}

async function freshFirst(event, url) {
	// "no-cache": the browser's own copy is checked with the site first, so a
	// file replaced by a deploy is never taken from the browser cache either.
	const network = fetchAndStore(
		event,
		new Request(event.request, { cache: "no-cache" }),
		MEDIA
	);
	let fresh;
	try {
		fresh = await inTime(network, FILE_TIMEOUT_MS);
		// A 404 is the site's own answer; a 5xx is the site down behind its
		// proxy, where the stored copy is better.
		if (fresh.status < 500) {
			return fresh;
		}
	} catch {
		// No network, or a slow one: the stored copy now, the network's answer
		// stored for next time.
		event.waitUntil(network.catch(() => undefined));
	}
	const stored = await storedCopy(MEDIA, event.request, url);
	return stored ?? noFile(event.request, fresh);
}

/** The page's own stored copy: its path, or Play for a screen of Play. */
async function ownPage(url) {
	const cache = await caches.open(PAGES);
	const path = pagePath(url);
	const anyCopy = { ignoreVary: true };
	return (
		(await cache.match(path, anyCopy)) ??
		(path.startsWith("/play/") ? cache.match("/play", anyCopy) : undefined)
	);
}

/** The stored copy that best stands in for a page no network answers. */
async function storedPage(url) {
	const cache = await caches.open(PAGES);
	return (await ownPage(url)) ?? cache.match("/", { ignoreVary: true });
}

async function page(event, url) {
	// Only whole pages of the portal are stored, never redirects or errors.
	const network = fetchAndStore(event, event.request, PAGES, pagePath(url));
	const answer = network.then(
		async (response) => {
			// The site is down behind its proxy: the stored page beats an error page.
			if (response.status >= 500) {
				return (await storedPage(url)) ?? response;
			}
			return response;
		},
		async (error) => {
			const stored = await storedPage(url);
			if (stored) {
				return stored;
			}
			throw error;
		}
	);
	try {
		return await inTime(answer, PAGE_TIMEOUT_MS);
	} catch {
		const own = await ownPage(url);
		if (own) {
			// A slow network may still answer: keep the page fresh for next time.
			event.waitUntil(answer.catch(() => undefined));
			return own;
		}
		// The page is still on its way: another page under its address, such as
		// the home page, would be the wrong one.
		return answer;
	}
}
