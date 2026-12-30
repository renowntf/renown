const DRAWERS = "rnDrawers";

/**
 * What the history entry of a jump on the page (a plain `#heading` link) has
 * to hold, or null when the entry is fine as it is.
 *
 * The browser makes that entry with an empty state, and Next's router does
 * nothing on Back to an entry without its own: the address changes and the
 * other page stays on show. `page` is the state of the page's own entry. An
 * open drawer has its own entry, so its mark does not come along.
 */
export function hashEntryState(
	entry: unknown,
	page: unknown
): Record<string, unknown> | null {
	if (entry || !(page && typeof page === "object")) {
		return null;
	}
	const state = { ...(page as Record<string, unknown>) };
	delete state[DRAWERS];
	return state.__NA === true ? state : null;
}
