// The bottom drawer's two heights, and what a finger on it means
// (hooks/use-drawer-levels.ts). Plain sums, so a test can hold them.

/** About half the screen, where every drawer opens, or nearly all of it. */
export type DrawerLevel = "full" | "half";

/** What a finger that has just begun to move does to the drawer. "leave" is
 * everything that is not the height's: the content scrolls, something inside
 * is swiped sideways, or the drawer at half height is pulled shut. */
export type DrawerDrag = "grow" | "leave" | "shrink" | "wait";

/** A swipe at least this fast, in px per ms, decides by itself. */
const FLICK = 0.5;
/** A slower one has to come this far, in px. */
const FAR = 60;

export function drawerDrag({
	dx,
	dy,
	level,
	scrolled,
}: {
	dx: number;
	dy: number;
	level: DrawerLevel;
	/** The finger is on content that is not at its top. */
	scrolled: boolean;
}): DrawerDrag {
	if (dx === 0 && dy === 0) {
		return "wait";
	}
	if (Math.abs(dx) > Math.abs(dy) || scrolled) {
		return "leave";
	}
	if (dy < 0) {
		return level === "half" ? "grow" : "leave";
	}
	return level === "full" ? "shrink" : "leave";
}

/** The height the drawer goes to once the finger is off it: `moved` px down
 * the screen (up is negative), at `speed` px per ms. */
export function drawerLevelAfter(
	level: DrawerLevel,
	moved: number,
	speed: number
): DrawerLevel {
	if (speed <= -FLICK) {
		return "full";
	}
	if (speed >= FLICK) {
		return "half";
	}
	if (level === "half") {
		return moved <= -FAR ? "full" : "half";
	}
	return moved >= FAR ? "half" : "full";
}
