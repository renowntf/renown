"use client";

// How tall the tallest plate in the lineup stands, in pixels. A plate grows
// with what it carries (a title, two honours, the numbers), and on a narrow
// screen its avatar stands over the name, so no fixed floor fits every
// squad. The lineup lifts its mercs to clear the tallest plate instead of
// letting a plate cover their legs.

import type { RefObject } from "react";
import { useEffect, useState } from "react";

/** Heights are rounded up to this step, so a poll that changes a number by a
 * pixel does not move the whole room. */
const STEP_PX = 4;

export function useTallestPlate(
	ref: RefObject<HTMLElement | null>,
	/** Changes when the plates do: who stands where, compact or not. */
	key: string,
	/** What to measure: the plates, or the name tags of the home lobby. */
	selector = ".sq-plate"
): number {
	const [tallest, setTallest] = useState(0);
	useEffect(() => {
		const root = ref.current;
		if (!root || key === "") {
			return;
		}
		const measure = () => {
			let most = 0;
			for (const plate of root.querySelectorAll<HTMLElement>(selector)) {
				most = Math.max(most, plate.offsetHeight);
			}
			setTallest(Math.ceil(most / STEP_PX) * STEP_PX);
		};
		const watch = new ResizeObserver(measure);
		for (const plate of root.querySelectorAll<HTMLElement>(selector)) {
			watch.observe(plate);
		}
		measure();
		return () => watch.disconnect();
	}, [ref, key, selector]);
	return tallest;
}
