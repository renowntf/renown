// The drawer's Tracked filter in the address: ?tracked=1. No browser code
// here (use-tracked-only.ts reads and writes it).

const TRACKED_PARAM = "tracked";

export function readTrackedOnly(search: string): boolean {
	return new URLSearchParams(search).get(TRACKED_PARAM) === "1";
}

/** The address with the filter on or off; the rest of it stays. */
export function trackedUrl(href: string, on: boolean): string {
	const url = new URL(href);
	if (on) {
		url.searchParams.set(TRACKED_PARAM, "1");
	} else {
		url.searchParams.delete(TRACKED_PARAM);
	}
	return `${url.pathname}${url.search}${url.hash}`;
}
