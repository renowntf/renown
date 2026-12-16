import { POST_MATCH_EVENT, QUEUE_EVENT } from "@renown/game-data";

import { publishEvent } from "./events";

// The site learns at once that a merc's party, invites or place in the queue
// changed (#42): QUEUE_EVENT on the merc's own stream topic. Without it a
// squadmate's change showed on the next poll, up to 15 seconds later. The
// polls stay, slower to matter: asking is also how a merc counts as here.

/** Tells these mercs to ask for their party and queue again. */
export function pushQueueChange(steamIds: Iterable<string>): void {
	for (const steamId of new Set(steamIds)) {
		publishEvent(`queue:${steamId}`, QUEUE_EVENT, {});
	}
}

/**
 * A game server said this merc's run ended: their site asks for the end
 * screen now, not on its next poll (up to 10 seconds later).
 */
export function pushRunEnded(steamId: string): void {
	publishEvent(`queue:${steamId}`, POST_MATCH_EVENT, {});
}

/**
 * Who a party change has to reach, collected while it runs and told when it
 * is done. The merc who made the change is left out: the answer to their
 * request already shows it.
 */
export function makePartyNews() {
	const waiting = new Set<string>();
	return {
		note(steamIds: readonly string[]): void {
			for (const steamId of steamIds) {
				waiting.add(steamId);
			}
		},
		send(actor: string): void {
			waiting.delete(actor);
			pushQueueChange(waiting);
			waiting.clear();
		},
	};
}
