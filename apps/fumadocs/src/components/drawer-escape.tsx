"use client";

import { useSidebar } from "fumadocs-ui/components/sidebar/base";
import { useEffect, useState } from "react";

import { useBackCloses, usePhone } from "@/lib/back-closes";

const TOC_OPEN = '[data-toc-popover-trigger][aria-expanded="true"]';

/** The "On this page" bar while it is folded out. */
function openToc(): HTMLElement | null {
	return document.querySelector<HTMLElement>(TOC_OPEN);
}

/** True while "On this page" is folded out. It has no open state of its own
 * to read, so this watches its bar. */
function useTocOpen(): boolean {
	const [open, setOpen] = useState(false);
	useEffect(() => {
		const sync = () => setOpen(openToc() !== null);
		sync();
		const watch = new MutationObserver(sync);
		watch.observe(document.body, {
			attributeFilter: ["aria-expanded"],
			attributes: true,
			childList: true,
			subtree: true,
		});
		return () => watch.disconnect();
	}, []);
	return open;
}

/**
 * Escape and, on a phone, Back close the two docs drawers Fumadocs does not
 * close that way itself: the phone's docs menu and "On this page", as they
 * close search, Ask AI and the other drawers (styles/drawers.css). "On this
 * page" is a fold-out with no close of its own, so its bar is pressed, the
 * same as a tap on it. Renders nothing.
 */
export function DrawerEscape() {
	const { mode, open, setOpen } = useSidebar();
	const phone = usePhone();
	const toc = useTocOpen();
	useBackCloses(phone && mode === "drawer" && open, () => setOpen(false));
	useBackCloses(phone && toc, () => openToc()?.click());

	useEffect(() => {
		const onKey = (event: KeyboardEvent) => {
			if (event.key !== "Escape") {
				return;
			}
			if (mode === "drawer" && open) {
				setOpen(false);
			}
			openToc()?.click();
		};
		window.addEventListener("keydown", onKey);
		return () => window.removeEventListener("keydown", onKey);
	}, [mode, open, setOpen]);

	return null;
}
