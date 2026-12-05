import {
	type HeadBanked,
	type MatchSquadMerc,
	parseHeadSack,
} from "@renown/game-data";

// The Head count of a run's report (GET /api/renown/match, `headCount`): the
// squad of the run, each merc with the robot heads their sync banked
// (head-rack-store.ts keeps them on the merc's row of the run). Built only
// from what is stored: no XP, loot or goals, which the API does not keep.
//
// It has the shape of the debrief (game-data debrief.ts), so parseRunDebrief
// reads it, but it is sent on its own: the site's debrief shows XP and loot
// sections, which would read as zeros here.

export interface HeadCountMerc {
	avatarUrl: string | null;
	classId: string | null;
	displayName: string;
	heads: readonly HeadBanked[];
	playerId: string;
	you: boolean;
}

/** The rows of a run as read for the squad, with their banked heads. */
interface HeadRow {
	heads?: unknown;
	steamId?: unknown;
}

/**
 * The squad with each merc's heads, in the squad's order. Null when nobody
 * in the run banked a head, so the report shows no Head count.
 */
export function matchHeadCount(
	squad: readonly MatchSquadMerc[],
	rows: readonly object[]
): { squad: HeadCountMerc[] } | null {
	const banked = new Map<string, readonly HeadBanked[]>();
	for (const row of rows) {
		const { heads, steamId } = row as HeadRow;
		if (typeof steamId === "string" && !banked.has(steamId)) {
			banked.set(steamId, parseHeadSack(heads));
		}
	}
	const mercs = squad.map((merc) => ({
		avatarUrl: merc.avatarUrl,
		classId: merc.classId,
		displayName: merc.displayName,
		heads: banked.get(merc.playerId) ?? [],
		playerId: merc.playerId,
		you: merc.you,
	}));
	return mercs.some((merc) => merc.heads.length > 0) ? { squad: mercs } : null;
}
