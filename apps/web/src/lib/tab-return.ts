// Tells listeners when the person comes back to this tab, so what may have
// changed elsewhere can be read again.

const tellers = new Set<() => void>();

function onReturn(): void {
	// The tab coming back fires both focus and visibilitychange.
	if (document.visibilityState === "hidden") {
		return;
	}
	for (const tell of tellers) {
		tell();
	}
}

/** Calls `tell` each time the tab is back in view. Returns the way to stop. */
export function onTabReturn(tell: () => void): () => void {
	// Its own entry per call: two callers may hand over the same function.
	const teller = () => tell();
	if (tellers.size === 0) {
		window.addEventListener("focus", onReturn);
		document.addEventListener("visibilitychange", onReturn);
	}
	tellers.add(teller);
	return () => {
		tellers.delete(teller);
		if (tellers.size === 0) {
			window.removeEventListener("focus", onReturn);
			document.removeEventListener("visibilitychange", onReturn);
		}
	};
}

/**
 * Calls `ask` when the tab is back in view, at most once every `everyMs`: a
 * page that was just asked for is not asked for again. Returns the way to
 * stop.
 */
export function askOnTabReturn(ask: () => void, everyMs: number): () => void {
	let last = Date.now();
	return onTabReturn(() => {
		const now = Date.now();
		// Also when the device's clock was set back.
		if (Math.abs(now - last) >= everyMs) {
			last = now;
			ask();
		}
	});
}
