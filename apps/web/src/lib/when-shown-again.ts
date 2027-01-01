/**
 * Runs `run` when Back shows this page again as it was left, with the state
 * it had then. Returns what stops it.
 */
export function whenShownAgain(
	run: () => void,
	page: EventTarget = window
): () => void {
	const onShow = (event: Event) => {
		if ((event as PageTransitionEvent).persisted) {
			run();
		}
	};
	page.addEventListener("pageshow", onShow);
	return () => page.removeEventListener("pageshow", onShow);
}

/**
 * Runs `run` when the person comes back to this tab: they may have done in
 * another one what this page waits for. Returns what stops it.
 */
export function whenBackOnTab(
	run: () => void,
	page: EventTarget & { visibilityState: string } = document
): () => void {
	const onChange = () => {
		if (page.visibilityState === "visible") {
			run();
		}
	};
	page.addEventListener("visibilitychange", onChange);
	return () => page.removeEventListener("visibilitychange", onChange);
}
