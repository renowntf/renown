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
