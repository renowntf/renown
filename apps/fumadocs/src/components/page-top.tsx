/**
 * The top of a docs page, first in what the page returns.
 *
 * The router scrolls a new page to its top only when the page's own boxes are
 * out of view. Fumadocs' outer box has no size (`display: contents`), so the
 * router saw only the "On this page" bar, which sticks to the window, and left
 * the new page halfway down.
 */
export function PageTop() {
	return <div aria-hidden="true" className="rn-page-top" />;
}
