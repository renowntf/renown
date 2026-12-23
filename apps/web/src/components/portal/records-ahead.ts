"use client";

// A page opened at a records address (/records/<mission>, /records/run/...,
// /records/player/..., /records/map/...) needs two chunks: the records
// screens' shared one and the screen's own (lazy-records.ts). Asked for one
// after the other, the second would wait for the first; this asks for both as
// the page's own code starts. /records itself needs no second one.

const SCREENS: Readonly<Record<string, () => Promise<unknown>>> = {
	map: () => import("./records-map"),
	player: () => import("./records-player"),
	run: () => import("./records-run"),
};

/** The chunks a records address needs, or none for any other address. */
export function recordsChunks(
	pathname: string
): readonly (() => Promise<unknown>)[] {
	const [root, what, id] = pathname.split("/").filter(Boolean);
	if (root !== "records" || !what) {
		return [];
	}
	const view = () => import("./records-view");
	const screen = Object.hasOwn(SCREENS, what) ? SCREENS[what] : undefined;
	if (screen) {
		// /records/map alone is the wall of maps, in the shared chunk.
		return id ? [view, screen] : [view];
	}
	return [view, () => import("./records-board")];
}

if (typeof window !== "undefined") {
	for (const load of recordsChunks(window.location.pathname)) {
		// A chunk that did not come is asked for again when it is drawn.
		load().catch(() => undefined);
	}
}
