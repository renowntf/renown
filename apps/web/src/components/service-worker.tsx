"use client";

import { useEffect } from "react";

import { BUILD_ID, SERVICE_WORKER_OFF } from "@/lib/build-id";

// Each message names the page's build: the worker of another build ignores
// it (public/sw/worker.js), so a deploy's worker is not kept waiting while
// the older one stores files for a page it is about to hand over.

/**
 * Tells the worker which files this page has loaded, so it stores them. On a
 * first visit the art, the typefaces and late code load before the worker
 * controls the page; without this they would be missing offline.
 */
function reportLoaded(): void {
	navigator.serviceWorker.ready
		.then((registration) => {
			const files = performance
				.getEntriesByType("resource")
				.map((entry) => entry.name)
				.filter((name) => name.startsWith(`${window.location.origin}/`));
			if (files.length > 0) {
				registration.active?.postMessage({
					build: BUILD_ID,
					files,
					type: "store",
				});
			}
		})
		.catch(() => undefined);
}

/**
 * Asks the worker to store the small art of every screen (see
 * app/offline-art.json), so a screen that was never opened still has its
 * pictures offline. The worker fetches nothing while the list is unchanged.
 */
function storeArt(): void {
	navigator.serviceWorker.ready
		.then((registration) => {
			registration.active?.postMessage({ build: BUILD_ID, type: "art" });
		})
		.catch(() => undefined);
}

/**
 * Installs the service worker that keeps the site usable without a network
 * (app/sw.js/route.ts, public/sw/). Only in a production build: in
 * development it would serve stale code. A build made with the kill switch
 * on (RENOWN_SW_OFF=1) removes the worker instead.
 */
export function ServiceWorker() {
	useEffect(() => {
		if (
			process.env.NODE_ENV !== "production" ||
			!("serviceWorker" in navigator)
		) {
			return;
		}
		if (SERVICE_WORKER_OFF) {
			navigator.serviceWorker
				.getRegistrations()
				.then((registrations) =>
					Promise.all(registrations.map((worker) => worker.unregister()))
				)
				.catch(() => undefined);
			return;
		}
		// "none": the browser asks the site for /sw.js on every check, never
		// its own cache, so a deploy's worker is found on the next load.
		navigator.serviceWorker
			.register("/sw.js", { scope: "/", updateViaCache: "none" })
			.then(() => {
				reportLoaded();
				storeArt();
			})
			.catch(() => undefined);
		// Again when the tab is left: by then every screen that was opened has
		// loaded its art.
		const onHide = () => {
			if (document.visibilityState === "hidden") {
				reportLoaded();
			}
		};
		document.addEventListener("visibilitychange", onHide);
		return () => document.removeEventListener("visibilitychange", onHide);
	}, []);
	return null;
}
