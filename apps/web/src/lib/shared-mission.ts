// Server code only. A shared mission of the workshop, for its page and its
// share card. An address nobody shares is told apart from an API that does
// not answer: only the first may say the mission is not here.

import type { SharedPlayerMission } from "@renown/game-data";

import { parseSharedMission } from "@/components/workshop/workshop-parse";

import { readApiAnswer } from "./server-api";

export const NO_SUCH_MISSION = "no-such-mission";

/** Kept this short so a page staff take down is gone at once. */
const REVALIDATE_SECONDS = 15;

export function readSharedAnswer(
	status: number,
	body: unknown
): SharedPlayerMission | typeof NO_SUCH_MISSION | null {
	if (status === 404) {
		return NO_SUCH_MISSION;
	}
	return status === 200 ? parseSharedMission(body) : null;
}

export function loadSharedMission(
	id: string
): Promise<SharedPlayerMission | typeof NO_SUCH_MISSION | null> {
	return readApiAnswer(
		`/api/renown/player-missions/${id}`,
		readSharedAnswer,
		{ revalidateSeconds: REVALIDATE_SECONDS }
	);
}
