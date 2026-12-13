"use client";

import { useSidebar } from "fumadocs-ui/components/sidebar/base";
import { useEffect } from "react";

/**
 * Escape closes the two docs drawers Fumadocs does not close on Escape
 * itself: the phone's docs menu and "On this page", as it closes search,
 * Ask AI and the other drawers (styles/drawers.css). "On this page" is a
 * fold-out with no close of its own, so Escape presses its bar, the same
 * as a tap on it. Renders nothing.
 */
export function DrawerEscape() {
	const { mode, open, setOpen } = useSidebar();

	useEffect(() => {
		const onKey = (event: KeyboardEvent) => {
			if (event.key !== "Escape") {
				return;
			}
			if (mode === "drawer" && open) {
				setOpen(false);
			}
			const toc = document.querySelector<HTMLElement>(
				'[data-toc-popover-trigger][aria-expanded="true"]'
			);
			toc?.click();
		};
		window.addEventListener("keydown", onKey);
		return () => window.removeEventListener("keydown", onKey);
	}, [mode, open, setOpen]);

	return null;
}
