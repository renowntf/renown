// Escape while a pass sheet is open closes the pass and nothing else. The
// sheet's own listener runs first and React renders the closed state before
// the frame's menu keys (use-menu-keys.ts) see the same key, so without the
// mark below that one Escape would also open the system menu.

/** Closes the pass on Escape and marks the key as used. True when it did. */
export function closePassOnEscape(
	event: Pick<KeyboardEvent, "key" | "preventDefault">,
	close: () => void
): boolean {
	if (event.key !== "Escape") {
		return false;
	}
	event.preventDefault();
	close();
	return true;
}
