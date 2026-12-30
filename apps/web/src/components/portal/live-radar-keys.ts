// Escape on the radar: it closes the card, then the big map, and does nothing
// else. The site's own Escape (shell/use-menu-keys.ts) hears the key after
// it, and would go back to the lobby.

/** Whether the radar uses this key press. It then marks the press as used. A
 * dialog over the page, such as the scoreboard, keeps its own Escape. */
export function takesEscape(
	event: Pick<KeyboardEvent, "defaultPrevented" | "key" | "preventDefault">,
	dialogOpen: boolean
): boolean {
	if (event.key !== "Escape" || event.defaultPrevented || dialogOpen) {
		return false;
	}
	event.preventDefault();
	return true;
}
