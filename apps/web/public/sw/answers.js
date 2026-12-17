// How the service worker answers a request (/sw.js loads this file after
// stores.js and routes.js, which picks one of these for each request):
//
// - storedFirst: built code (/_next/static) and files whose URL names the
//   build (?v=<id>). The same URL never changes, so a stored copy is never
//   out of date.
// - freshFirst: art, icons and anything else that keeps its name when a
//   deploy replaces it. Asked again every time (a 304 when unchanged); the
//   stored copy only stands in without a network, or when it is slow.
// - page: a page from the network, the stored copy without one.

/* global MEDIA, PAGES, isEmptyBuilt, trim */
/* exported freshFirst, page, storedFirst */

/** How long a file may take before its stored copy is served instead. */
const FILE_TIMEOUT_MS = 3000;
/** How long a page may take before its stored copy is served instead. */
const PAGE_TIMEOUT_MS = 4000;

/** Slashes at the end of a path. */
const TRAILING_SLASHES = /\/+$/;

/** The key a page is stored under: its path, "/" for the home page. */
function pagePath(url) {
	return url.pathname.replace(TRAILING_SLASHES, "") || "/";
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

/** The stored copy that best stands in for a page. */
async function storedPage(url) {
	const cache = await caches.open(PAGES);
	const path = pagePath(url);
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
	const path = pagePath(url);
	// Only whole pages of the portal are stored, never redirects or errors.
	const network = fetchAndStore(event, event.request, PAGES, path);
	try {
		const response = await inTime(network, PAGE_TIMEOUT_MS);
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
