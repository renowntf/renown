"use client";

import { useEffect } from "react";

/**
 * The one way to let a drag through: a screen that really uses drag and drop
 * marks its handle `data-drag="on"`. Nothing does today.
 */
const DRAG_ON = '[data-drag="on"]';

interface DragTarget {
	closest?: (selector: string) => unknown;
	parentElement?: DragTarget | null;
}

/** Whether a drag that starts here is one the site means to allow. */
export function dragAllowed(target: unknown): boolean {
	const node = target as DragTarget | null | undefined;
	// A drag of selected words starts on a text node, which has no `closest`.
	const element =
		typeof node?.closest === "function" ? node : node?.parentElement;
	return (
		typeof element?.closest === "function" && Boolean(element.closest(DRAG_ON))
	);
}

/** Cancels the drag unless it starts inside a `data-drag="on"` handle. */
export function cancelDrag(event: {
	preventDefault: () => void;
	target: unknown;
}) {
	if (!dragAllowed(event.target)) {
		event.preventDefault();
	}
}

/**
 * A game menu, not a document: nothing on the site can be dragged off the
 * page. Not a picture, not a link, not a button, not a line of selected
 * words. The rule is "every drag is cancelled", not a list of things to
 * block, so a new screen is covered the day it is added. CSS (the reset's
 * `-webkit-user-drag`) stops most of it in Chrome and Safari before this
 * loads; Firefox ignores that rule and no CSS stops a drag of selected words,
 * so the drag is cancelled here as it starts.
 */
export function NoDrag() {
	useEffect(() => {
		document.addEventListener("dragstart", cancelDrag, true);
		return () => {
			document.removeEventListener("dragstart", cancelDrag, true);
		};
	}, []);
	return null;
}
