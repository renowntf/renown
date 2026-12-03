// The site is a fixed frame, like a game's menu: the window never scrolls.
// A screen that is longer than the frame scrolls inside it.

/** Marks the element a screen scrolls in. */
export const screenScrollProps = { "data-screen-scroll": "" } as const;

/** Takes the screen on show back to its top. */
export function scrollScreenTop(smooth = false) {
	document
		.querySelector("[data-screen-scroll]")
		?.scrollTo({ behavior: smooth ? "smooth" : "auto", top: 0 });
}
