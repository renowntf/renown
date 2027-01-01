"use client";

// Marks the box it is in with `data-near` while that box is on the screen or
// close to it. The page's stylesheets run a box's costly motion only then: an
// animation nobody sees can still wake the page on every frame (#322).

import { useEffect, useRef } from "react";

/** How far outside the screen a box already counts as near. */
const MARGIN = "200px";

/** Goes inside the box to watch; draws nothing itself. */
export function NearScreen() {
	const ref = useRef<HTMLSpanElement>(null);

	useEffect(() => {
		const box = ref.current?.parentElement;
		if (!box) {
			return;
		}
		const watch = new IntersectionObserver(
			(seen) =>
				box.toggleAttribute("data-near", Boolean(seen.at(-1)?.isIntersecting)),
			{ rootMargin: MARGIN }
		);
		watch.observe(box);
		return () => {
			watch.disconnect();
			box.removeAttribute("data-near");
		};
	}, []);

	return <span hidden ref={ref} />;
}
