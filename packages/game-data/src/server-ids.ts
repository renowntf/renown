// Renown game server ids that were renamed (#222). The first servers were
// named for Chicago, but they run in Singapore. A game server now reports
// its new id; runs, progress and links stored under an old id stay where
// they are and show the new id.

/** Old id -> the id the same server uses now. */
export const RENAMED_SERVER_IDS: ReadonlyMap<string, string> = new Map([
	["expeditions-chicago", "expeditions-sg"],
	["missions-chicago", "missions-sg"],
]);

/** The id a server goes by now: a renamed id gives its new one. */
export function currentServerId(serverId: string): string {
	return RENAMED_SERVER_IDS.get(serverId) ?? serverId;
}

/** The old ids of a server that was renamed, none for any other. */
export function formerServerIds(serverId: string): string[] {
	return [...RENAMED_SERVER_IDS].flatMap(([from, to]) =>
		to === serverId ? [from] : []
	);
}
