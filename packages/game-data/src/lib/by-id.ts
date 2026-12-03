// One lookup for the id tables (playlists, modifiers, tiers, contracts):
// the entry with this id, or an "Unknown <what>: <id>" error.

export function byId<T extends { id: string }>(
	list: readonly T[],
	id: string,
	what: string
): T {
	const found = list.find((entry) => entry.id === id);
	if (!found) {
		throw new Error(`Unknown ${what}: ${id}`);
	}
	return found;
}
