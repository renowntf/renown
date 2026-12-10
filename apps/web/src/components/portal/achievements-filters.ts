// The Achievements page's filter chips. A chip stands only while it shows
// some coins but not all, so no chip opens an empty page or repeats
// Everything; with Everything alone left there is nothing to choose and no
// chips show.

import type { AchievementState } from "@renown/game-data";

export type AchievementFilter = "all" | "progress" | "struck";

const FILTERS: readonly (readonly [AchievementFilter, string])[] = [
	["all", "Everything"],
	["struck", "Struck"],
	["progress", "Still to go"],
];

/** Whether a coin shows under a filter. */
export function filterShows(
	filter: AchievementFilter,
	state: Pick<AchievementState, "next" | "tier">
): boolean {
	if (filter === "struck") {
		return state.tier >= 0;
	}
	if (filter === "progress") {
		return state.next !== null;
	}
	return true;
}

/** The chips to show, each with its label, in order. A chip that shows no
 *  coin, or every coin (Everything again), drops; none show when only
 *  Everything would be left. */
export function openFilters(
	states: readonly Pick<AchievementState, "next" | "tier">[]
): readonly (readonly [AchievementFilter, string])[] {
	const open = FILTERS.filter(([id]) => {
		if (id === "all") {
			return true;
		}
		const shown = states.filter((state) => filterShows(id, state)).length;
		return shown > 0 && shown < states.length;
	});
	return open.length > 1 ? open : [];
}
