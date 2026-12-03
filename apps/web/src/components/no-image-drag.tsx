"use client";

import { useEffect } from "react";

/** What counts as a picture: a press on any of these never starts a drag. */
const PICTURE = "img, picture, svg, video, canvas";

/**
 * A game menu, not a document: no picture on the site can be dragged off the
 * page. CSS (index.css) stops it in Chrome and Safari; Firefox ignores that
 * rule, and a picture inside a link would still drag the link, so the drag is
 * also cancelled here when it starts on a picture. Nothing on the site uses
 * drag and drop on purpose.
 */
export function NoImageDrag() {
	useEffect(() => {
		let pressedPicture = false;
		const onDown = (event: PointerEvent) => {
			const target = event.target;
			pressedPicture =
				target instanceof Element && target.closest(PICTURE) !== null;
		};
		const onDragStart = (event: DragEvent) => {
			const target = event.target;
			if (
				pressedPicture ||
				(target instanceof Element && target.closest(PICTURE) !== null)
			) {
				event.preventDefault();
			}
		};
		document.addEventListener("pointerdown", onDown, true);
		document.addEventListener("dragstart", onDragStart, true);
		return () => {
			document.removeEventListener("pointerdown", onDown, true);
			document.removeEventListener("dragstart", onDragStart, true);
		};
	}, []);
	return null;
}
