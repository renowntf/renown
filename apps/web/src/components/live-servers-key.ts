import type { LiveCounts } from "@renown/game-data";

// The server list follows the live counts (use-server-activity.ts): every
// heartbeat a game server sends that changes them is pushed on the topic
// `live-counts`. Only a change the list shows sends it asking again: a
// server that came or went, changed map, gained or lost a merc, or has a new
// address, status or held slot (its `changedAt`), a slot the queue holds too.
// Any other change in the queue or the chat does not.

/** What of the live counts the server list shows, as one string. */
export function liveServersKey(counts: LiveCounts): string {
	return counts.servers
		.map((server) =>
			[
				server.serverId,
				server.map,
				server.players,
				server.maxPlayers,
				server.playlistId ?? "",
				server.changedAt ?? "",
			].join("|")
		)
		.sort((a, b) => (a < b ? -1 : Number(a > b)))
		.join(",");
}

/**
 * Whether the server list should ask again: the key changed from the one
 * before. The API pushes counts only when something changed, so the first
 * ones on a page are a change too: the list on screen is from before them
 * (#777).
 */
export function liveServersChanged(
	before: string | null,
	next: string
): boolean {
	return before !== next;
}
