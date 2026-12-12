"use client";

// What waits while a merc is in the queue or a game: no quiet reload for a
// new deploy (fresh-build.tsx), and no lobby music once the queue finds a
// game or while they play it (game-found.ts).

import { useEffect } from "react";

import { useQuietReloadHold } from "./fresh-build";
import { isGameFound, type QueueAt } from "./game-found";
import { holdMusic } from "./music";

export function useQueueHolds(
	partyQueue: QueueAt | null | undefined,
	ticket: QueueAt | null,
	inLiveMatch: boolean
): void {
	useQuietReloadHold(Boolean(partyQueue) || ticket !== null);
	const found = isGameFound(partyQueue, ticket, inLiveMatch);
	useEffect(() => {
		holdMusic("match", found);
	}, [found]);
	useEffect(() => () => holdMusic("match", false), []);
}
