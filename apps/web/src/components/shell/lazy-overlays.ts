"use client";

// The portal's overlays that only open on demand (renown-portal.tsx): the
// system menu, the Duck Pass dialog and the screen while TF2 opens. Each is
// its own chunk, so the first view does not load them; the browser fetches
// them in a quiet moment after the page loads, so opening one never waits.

import dynamic from "next/dynamic";

const loadSystemMenu = () =>
	import("./system-menu").then((module) => module.SystemMenu);
const loadDuckPass = () =>
	import("../portal/pass-dialog").then((module) => module.DuckPassDialog);
const loadLaunch = () =>
	import("./launch-overlay").then((module) => module.LaunchOverlay);

export const SystemMenu = dynamic(loadSystemMenu, { ssr: false });
export const DuckPassDialog = dynamic(loadDuckPass, { ssr: false });
export const LaunchOverlay = dynamic(loadLaunch, { ssr: false });

function warm(): void {
	for (const load of [loadSystemMenu, loadDuckPass, loadLaunch]) {
		load().catch(() => undefined);
	}
}

if (typeof window !== "undefined") {
	const idle = () =>
		typeof window.requestIdleCallback === "function"
			? window.requestIdleCallback(warm, { timeout: 5000 })
			: window.setTimeout(warm, 2000);
	if (document.readyState === "complete") {
		idle();
	} else {
		window.addEventListener("load", idle, { once: true });
	}
}
