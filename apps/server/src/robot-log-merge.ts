import {
	bookRobotById,
	currentRobotId,
	HALLOWEEN_BOSS_CLASS,
	type RobotCatalogEntry,
	type RobotLogEntry,
	type RobotReportEntry,
} from "@renown/game-data";

// One entry a robot for the robot log (robot-log-store.ts): the plain Heavy
// has rows and reports under two ids, "heavy" and the old "heavyweapons"
// (currentRobotId in game-data). They add up here, and nothing stored moves.

/** Whether the Collector's Book has a place for this robot: the stock roster,
 * the robots only AOT has and the Halloween bosses. A giant with no name of
 * its own is the Book's "giant-<class>". */
export function isInBook(entry: RobotReportEntry): boolean {
	return (
		entry.class === HALLOWEEN_BOSS_CLASS ||
		bookRobotById(entry.id) !== undefined ||
		(entry.giant && bookRobotById(`giant-${entry.id}`) !== undefined)
	);
}

/** The robots of a report under the ids they go by now, one entry an id: a
 * game server with the old plugin can list the plain Heavy under both. */
export function currentEntries(
	robots: readonly RobotReportEntry[]
): readonly RobotReportEntry[] {
	const entries = new Map<string, RobotReportEntry>();
	for (const robot of robots) {
		const id = currentRobotId(robot.id);
		const before = entries.get(id);
		entries.set(
			id,
			before
				? {
						...before,
						destroyed: before.destroyed + robot.destroyed,
						seen: before.seen + robot.seen,
					}
				: { ...robot, id }
		);
	}
	return [...entries.values()];
}

/** The earlier of two dates, either of them missing or not. */
function earliest(a: string | null, b: string | null): string | null {
	if (!(a && b)) {
		return a ?? b;
	}
	return a < b ? a : b;
}

/**
 * One entry a robot: rows under an old id and the current one add up. The
 * normal size and the giant size of one id stay apart, because the
 * Collector's Book files them as two robots.
 */
export function mergedLog(entries: readonly RobotLogEntry[]): RobotLogEntry[] {
	const merged = new Map<string, RobotLogEntry>();
	for (const entry of entries) {
		const key = `${entry.id}:${entry.giant}`;
		const before = merged.get(key);
		if (!before) {
			merged.set(key, entry);
			continue;
		}
		const [first, later] =
			entry.firstSeenAt < before.firstSeenAt
				? [entry, before]
				: [before, entry];
		merged.set(key, {
			...first,
			destroyed: first.destroyed + later.destroyed,
			firstDestroyedAt: earliest(
				first.firstDestroyedAt,
				later.firstDestroyedAt
			),
			lastSeenAt:
				first.lastSeenAt > later.lastSeenAt
					? first.lastSeenAt
					: later.lastSeenAt,
			missions: [...new Set([...first.missions, ...later.missions])],
			seen: first.seen + later.seen,
		});
	}
	return [...merged.values()];
}

/** One catalog entry a robot, with the missions of both its ids. */
export function mergedCatalog(
	entries: readonly RobotCatalogEntry[]
): RobotCatalogEntry[] {
	const merged = new Map<string, RobotCatalogEntry>();
	for (const entry of entries) {
		const before = merged.get(entry.id);
		merged.set(entry.id, {
			...(before ?? entry),
			missions: [...new Set([...(before?.missions ?? []), ...entry.missions])],
		});
	}
	return [...merged.values()];
}
