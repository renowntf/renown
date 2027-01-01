// Animations that never end, kept away from the page's main thread. The
// browser moves them by itself, but with a listener for "animationiteration"
// anywhere on the page it wakes the main thread around every round of every
// one of them, and works out the styles of all that move each time. React
// puts such a listener on every page for onAnimationIteration, which nothing
// here uses: the snow and the pass cards kept a phone a third busy for good
// (renowntf/renown#322). So an inline script (app/layout.tsx) leaves that one
// listener out, before React is there to add it.

/** The event no code of the site may wait for: it never comes. */
export const ROUND_EVENT = "animationiteration";

/**
 * Leaves out every listener for `event` from here on. Uses nothing outside
 * its own body and its arguments: its text is the inline script
 * (quietAnimationsScript).
 */
export function leaveOutListeners(
	targets: Pick<EventTarget, "addEventListener">,
	event: string
): void {
	const add = targets.addEventListener;
	targets.addEventListener = function (
		this: EventTarget,
		type: string,
		listener: EventListenerOrEventListenerObject,
		options?: AddEventListenerOptions | boolean
	) {
		if (type !== event) {
			add.call(this, type, listener, options);
		}
	};
}

/** The inline script that keeps endless animations off the main thread. */
export function quietAnimationsScript(): string {
	return `(${leaveOutListeners.toString()})(EventTarget.prototype,${JSON.stringify(ROUND_EVENT)});`;
}
