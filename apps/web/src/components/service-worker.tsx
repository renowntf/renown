"use client";

import { useEffect } from "react";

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
				registration.active?.postMessage({ files, type: "store" });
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
			registration.active?.postMessage({ type: "art" });
		})
		.catch(() => undefined);
}

/**
 * Installs the service worker that keeps the site usable without a network.
 * Only in a production build: in development it would serve stale code.
 */
export function ServiceWorker() {
	useEffect(() => {
		if (
			process.env.NODE_ENV !== "production" ||
			!("serviceWorker" in navigator)
		) {
			return;
		}
		navigator.serviceWorker
			.register("/sw.js", { scope: "/" })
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
