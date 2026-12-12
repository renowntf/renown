// Escape while a pass sheet is open closes the pass and nothing else. The
// sheet's own listener runs first and React renders the closed state before
// the frame's menu keys (use-menu-keys.ts) see the same key, so without the
// mark below that one Escape would also open the system menu.

import { useEffect } from "react";

import { playSound } from "../sound";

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

/** While the Duck Pass is open, Escape closes it with the panel's sound. */
export function usePassEscape(
	open: boolean,
	setOpen: (open: boolean) => void
): void {
	useEffect(() => {
		if (!open) {
			return;
		}
		function closeOnEscape(event: KeyboardEvent) {
			closePassOnEscape(event, () => {
				playSound("panel-close");
				setOpen(false);
			});
		}
		window.addEventListener("keydown", closeOnEscape);
		return () => window.removeEventListener("keydown", closeOnEscape);
	}, [open, setOpen]);
}
