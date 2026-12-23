// Which answer the service worker gives a GET request (/sw.js loads this
// file after stores.js). A plain function of the request, so it is tested
// on its own (src/lib/sw-routes.test.ts):
//
// - "skip": the browser fetches it, the worker stores nothing. Other sites,
//   data, sign-in, the worker's own files, the build check, client-side
//   navigation data and streamed music.
// - "page": a page, from the network first (answers.js page).
// - "stored": a file whose URL never changes content: built code
//   (/_next/static) and art whose URL names the build (?v=<id>).
// - "fresh": art, icons, models and anything else that keeps its name when
//   a deploy replaces it. Asked again every time, the stored copy only
//   stands in without a network.

/* exported isBuilt, isMedia, isPrivate, isResized, routeOf */

/** Next's picture optimizer, and its address in this site's pages. */
const RESIZED = /^\/(?:_next\/image|pictures\/[^/]+\/picture\.webp)$/;

/** A resized picture (src/lib/picture-cache.ts), by its path. */
function isResized(path) {
	return RESIZED.test(path);
}

/** Built files carry a hash in their name: a stored copy is never out of date. */
function isBuilt(url) {
	return url.pathname.startsWith("/_next/static/");
}

/** Art, sounds, models and icons, which keep their name when replaced. */
function isMedia(url) {
	return (
		isResized(url.pathname) ||
		url.pathname.startsWith("/assets/") ||
		url.pathname.startsWith("/icons/") ||
		url.pathname === "/favicon.ico" ||
		url.pathname === "/manifest.webmanifest"
	);
}

/** Never stored: data, sign-in, the admin screen, deploy hooks, the worker. */
function isPrivate(url) {
	const path = url.pathname;
	return (
		path.startsWith("/api/") ||
		path.startsWith("/admin") ||
		path.startsWith("/login") ||
		path.startsWith("/success") ||
		path.startsWith("/__") ||
		path.startsWith("/sw/") ||
		path === "/sw.js" ||
		path === "/version.json"
	);
}

/** A URL that names the build it belongs to (src/lib/build-id.ts versioned). */
function isVersioned(url) {
	return url.searchParams.has("v");
}

/**
 * What to do with a GET request.
 * @param {URL} url the request's URL
 * @param {{ origin: string, mode: string, range: boolean, rsc: boolean }} request
 *   the worker's own origin, the request's mode, and whether it asks for
 *   part of a file or for client-side navigation data
 * @returns {"skip" | "page" | "stored" | "fresh"}
 */
function routeOf(url, request) {
	if (url.origin !== request.origin || isPrivate(url)) {
		return "skip";
	}
	// Data for client-side navigation: never stored.
	if (request.rsc || url.searchParams.has("_rsc")) {
		return "skip";
	}
	// The menu music streams in parts (Range requests), which a cache cannot
	// hold, and 61 MB of it would push the art out: the browser fetches it.
	if (request.range || url.pathname.startsWith("/assets/music/")) {
		return "skip";
	}
	if (request.mode === "navigate") {
		return "page";
	}
	if (isBuilt(url)) {
		return "stored";
	}
	if (isMedia(url)) {
		return isVersioned(url) && !isResized(url.pathname) ? "stored" : "fresh";
	}
	return "skip";
}
