// Whether the visitor asked their system for less motion. Animations check it
// before they start and show a still frame instead. Low performance mode
// (lib/low-perf) asks for the same still frames.

import { lowPerfOn } from "./low-perf/store";

export const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";

/** True when the visitor prefers reduced motion or low performance mode is
 * on; false on the server. */
export function prefersReducedMotion(): boolean {
	return (
		typeof window !== "undefined" &&
		((typeof window.matchMedia === "function" &&
			window.matchMedia(REDUCED_MOTION_QUERY).matches) ||
			lowPerfOn())
	);
}
