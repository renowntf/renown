// The id of this build of the site, set by next.config.ts and inlined into
// the code at build time. The service worker names its stores with it
// (app/sw.js/route.ts), the page compares it with the deployed one
// (app/version.json/route.ts, components/fresh-build.tsx), and the files
// that keep their name from one deploy to the next (the icons) carry it in
// their URL, so a visitor never gets last deploy's copy of them from a cache.

/** "dev" outside a build (the dev server's worker is off, tests). */
export const BUILD_ID: string = process.env.RENOWN_BUILD_ID || "dev";

/**
 * The kill switch: a build made with RENOWN_SW_OFF=1 serves a worker that
 * removes itself and registers none (infra/dokploy/README.md, "Caching").
 */
export const SERVICE_WORKER_OFF: boolean = process.env.RENOWN_SW_OFF === "1";

/** A same-site file's URL with this build in it: "/icons/a.png?v=<id>". */
export function versioned(path: string, build: string = BUILD_ID): string {
	const hash = path.indexOf("#");
	const bare = hash === -1 ? path : path.slice(0, hash);
	const fragment = hash === -1 ? "" : path.slice(hash);
	const joiner = bare.includes("?") ? "&" : "?";
	return `${bare}${joiner}v=${encodeURIComponent(build)}${fragment}`;
}
