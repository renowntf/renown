// A merc's XP from a run's debrief (debrief.ts). Apart from it: the lobby's
// squad only adds these up, and must not bring in the code that reads a
// debrief, with the robot heads and the trade goods it knows.

import type { DebriefMerc } from "./debrief";

/** All the XP a merc earned in the run. */
export function debriefXpTotal(merc: Pick<DebriefMerc, "xp">): number {
	const { completion, contracts, credits, haul, stars } = merc.xp;
	return completion + contracts + credits + haul + stars;
}
