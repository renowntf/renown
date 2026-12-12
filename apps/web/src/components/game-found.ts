// Lobby music is for the lobby. Once the queue finds the merc a game (the
// party queue or the lobby ticket is past "searching"), and while the site
// sees them in a live match, the menu music holds (music.ts, hold "match").
// A click on the site does not bring it back; leaving the queue or the match
// does.

/** A queue as far as the music cares: its stage, when there is one. */
export interface QueueAt {
	stage: string;
}

export function isGameFound(
	partyQueue: QueueAt | null | undefined,
	ticket: QueueAt | null | undefined,
	inLiveMatch: boolean
): boolean {
	return inLiveMatch || pastSearching(partyQueue) || pastSearching(ticket);
}

function pastSearching(queue: QueueAt | null | undefined): boolean {
	return queue !== null && queue !== undefined && queue.stage !== "searching";
}
