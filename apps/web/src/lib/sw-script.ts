// The text of /sw.js (app/sw.js/route.ts). The worker itself is plain
// script in public/sw/; /sw.js names this build and loads those files with
// the build in their URL. So every build serves a different /sw.js, which is
// what makes a browser install the new worker, and its stores carry the
// build in their name (public/sw/stores.js).

import { versioned } from "./build-id";

/** The worker's files, in the order they are loaded. */
export const WORKER_FILES = [
	"/sw/stores.js",
	"/sw/routes.js",
	"/sw/answers.js",
	"/sw/worker.js",
] as const;

/** The kill switch: a worker that removes itself (public/sw/off.js). */
export const OFF_FILE = "/sw/off.js";

/**
 * The script of /sw.js for a build.
 * @param off true for the kill switch (RENOWN_SW_OFF=1 at build time)
 */
export function workerScript(build: string, off = false): string {
	const files = off ? [OFF_FILE] : WORKER_FILES;
	const imports = files
		.map((file) => JSON.stringify(versioned(file, build)))
		.join(", ");
	return [
		`// renown.tf service worker, build ${JSON.stringify(build)}.`,
		`self.RENOWN_BUILD = ${JSON.stringify(build)};`,
		`importScripts(${imports});`,
		"",
	].join("\n");
}
