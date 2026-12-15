import { PRESENCE_EVENT, type PresenceEventData } from "@renown/game-data";

import { publishEvent } from "./events";

// The site learns at once that a merc joined or left a game server (#1):
// each live report (POST /api/renown/server-live) is compared with the one
// before it, and every merc who came or went gets PRESENCE_EVENT on their
// own stream topic, `queue:<steamId>` (`queue:me` to the site). Without it
// the match bar waited for its next poll, which ran only while the server
// list already showed mercs on a server.

/**
 * Pushes who joined and who left a server between two reports. `before` is
 * missing for the first report, and from a match stored by an older API.
 */
export function pushPresence(
	serverId: string,
	before: readonly string[] | null | undefined,
	after: readonly string[]
): void {
	const was = new Set(Array.isArray(before) ? before : []);
	const now = new Set(after);
	for (const steamId of now) {
		if (!was.has(steamId)) {
			send(steamId, { inGame: true, serverId });
		}
	}
	for (const steamId of was) {
		if (!now.has(steamId)) {
			send(steamId, { inGame: false, serverId });
		}
	}
}

function send(steamId: string, data: PresenceEventData): void {
	publishEvent(`queue:${steamId}`, PRESENCE_EVENT, data);
}
