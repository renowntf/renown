// How long a browser or a cache in front of the site (Cloudflare) may keep
// each kind of answer. One place for next.config.ts headers() and the page
// header set in proxy.ts (infra/dokploy/README.md, "Caching").

/**
 * Pages: never kept by a shared cache, and checked with the site on every
 * load. A page names the build's code and art, so an old copy would load
 * files a deploy removed.
 */
export const PAGE_CACHE_CONTROL = "private, no-cache";

/**
 * Files that keep their name when a deploy replaces them (art, models,
 * the favicon, the manifest): checked with the site on every load, a 304
 * when unchanged.
 */
export const REVALIDATE_CACHE_CONTROL = "no-cache";

/**
 * The service worker and the build check: "private" too, so Cloudflare's
 * Browser Cache TTL does not stretch them to hours.
 */
export const WORKER_CACHE_CONTROL = "private, no-cache";

/** A file whose URL carries the build id: the same URL never changes. */
export const IMMUTABLE_CACHE_CONTROL = "public, max-age=31536000, immutable";
