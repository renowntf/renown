// The service worker's stores (/sw.js loads this file first).
// Each build has its own stores, named "renown-<build>-<kind>", so a new
// deploy's worker starts clean and drops every store of an older one when it
// takes over.

/* exported CORE, MEDIA, PAGES, STATIC, dropOldStores, filesOf, isEmptyBuilt, storeAll, trim */

/* global isResized */

/** This build's id, set by /sw.js before it loads this file. */
const BUILD = self.RENOWN_BUILD;
const PREFIX = `renown-${BUILD}-`;
const PAGES = `${PREFIX}pages`;
const STATIC = `${PREFIX}static`;
const MEDIA = `${PREFIX}media`;

/** Stored entries above these counts are dropped, oldest first. */
const LIMITS = { [MEDIA]: 500, [PAGES]: 40, [STATIC]: 600 };

/** What a browser sends for a picture, so a resized one is stored as WebP. */
const PICTURE_ACCEPT =
	"image/avif,image/webp,image/apng,image/svg+xml,image/*,*/*;q=0.8";

/**
 * Files every screen needs that no page names in its HTML: the styles load
 * the two TF2 typefaces, the browser asks for the other two by itself.
 */
const CORE = [
	"/assets/tf2/tf2-build-latin.woff2",
	"/assets/tf2/tf2-secondary-latin.woff2",
	"/favicon.ico",
	"/manifest.webmanifest",
];

/**
 * Whether a built file (/_next/static: code, styles, fonts) answered with no
 * body. A deploy that is switching over can answer 200 with nothing; stored,
 * that empty file would stand in for the real one for as long as the build
 * lasts (a page without its styles). Other files are not read.
 */
async function isEmptyBuilt(file, response) {
	const raw = typeof file === "string" ? file : file.url;
	const url = new URL(raw, self.location.origin);
	if (!url.pathname.startsWith("/_next/static/")) {
		return false;
	}
	try {
		return (await response.clone().arrayBuffer()).byteLength === 0;
	} catch {
		return true;
	}
}

/**
 * Drops the oldest entries above the store's limit. The core files are
 * stored first, so they are the oldest of the media store: they always
 * stay, or a screen opened offline would lose its typefaces.
 */
async function trim(cacheName) {
	const cache = await caches.open(cacheName);
	const kept = cacheName === MEDIA ? CORE : [];
	const keys = (await cache.keys()).filter(
		(request) => !kept.includes(new URL(request.url).pathname)
	);
	const limit = (LIMITS[cacheName] ?? Number.POSITIVE_INFINITY) - kept.length;
	for (const request of keys.slice(0, Math.max(0, keys.length - limit))) {
		await cache.delete(request);
	}
}

/**
 * Deletes every store that is not this build's: those of an older deploy,
 * and the "renown-v1-*" stores of the first worker, which kept its stores
 * from one deploy to the next. Answers the names deleted.
 */
async function dropOldStores() {
	const old = (await caches.keys()).filter((name) => !name.startsWith(PREFIX));
	await Promise.all(old.map((name) => caches.delete(name)));
	return old;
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
					cache: "no-cache",
					headers: isResized(file.split("?")[0])
						? { Accept: PICTURE_ACCEPT }
						: undefined,
				});
				if (
					response.ok &&
					response.type === "basic" &&
					!(await isEmptyBuilt(file, response))
				) {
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
