// The Head count of a run report: who picked up which robot heads. The kinds,
// caps and stacks are in robot-heads.ts.

import { type HeadBanked, parseHeadSack } from "./robot-heads";

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** One merc of a run's Head count: who they are and the heads they banked.
 * A debrief merc (debrief.ts) has the same fields. */
export interface HeadCountMerc {
	avatarUrl: string | null;
	classId: string | null;
	displayName: string;
	heads: readonly HeadBanked[];
	playerId: string;
	you: boolean;
}

/** Mercs in a run's Head count, as many as a squad holds. */
const HEAD_COUNT_SQUAD_MAX = 10;

function shortText(value: unknown, max: number): string | null {
	return typeof value === "string" && value.length > 0
		? value.slice(0, max)
		: null;
}

/**
 * Reads `headCount` of GET /api/renown/match: the squad with the robot heads
 * each merc banked from the run. Null when it is missing, malformed or no
 * merc has a head, so the report shows no Head count.
 */
export function parseHeadCount(
	value: unknown
): { squad: readonly HeadCountMerc[] } | null {
	if (!(isRecord(value) && Array.isArray(value.squad))) {
		return null;
	}
	let you = false;
	const squad = value.squad
		.flatMap((entry): HeadCountMerc[] => {
			const playerId = isRecord(entry) ? shortText(entry.playerId, 64) : null;
			if (!(isRecord(entry) && playerId)) {
				return [];
			}
			const avatar = shortText(entry.avatarUrl, 400);
			// Only the first merc marked is the reader.
			const isYou = entry.you === true && !you;
			you ||= isYou;
			return [
				{
					avatarUrl: avatar && /^https:\/\//.test(avatar) ? avatar : null,
					classId: shortText(entry.classId, 20),
					displayName: shortText(entry.displayName, 32) ?? "Merc",
					heads: parseHeadSack(entry.heads),
					playerId,
					you: isYou,
				},
			];
		})
		.slice(0, HEAD_COUNT_SQUAD_MAX);
	return squad.some((merc) => merc.heads.length > 0) ? { squad } : null;
}
