import type { Db } from "mongodb";

import type { PlaceFrom } from "./ticket-model";

// Where a report was about when the player did not say: the server they are
// on right now (the live matches the game servers report), else the one of
// their latest run session. A report written days later names nothing.

const LIVE_MATCHES = "renown_live_matches";
const RUN_SESSIONS = "renown_run_sessions";
/** As routes/live.ts: a live match older than this has ended. */
const LIVE_FRESH_MS = 120_000;
/** A run session older than this is not the match the report is about. */
const SESSION_FRESH_MS = 3 * 24 * 60 * 60_000;

export interface Place {
	from: PlaceFrom;
	map: string | null;
	server: string | null;
}

function text(value: unknown): string | null {
	return typeof value === "string" && value.trim()
		? value.trim().slice(0, 80)
		: null;
}

/** The server and map of a merc's latest match, or null. */
export async function latestPlaceOf(
	db: Db,
	steamId: string,
	now: number
): Promise<Place | null> {
	const live = await db
		.collection<{ _id: string; label?: unknown; map?: unknown }>(LIVE_MATCHES)
		.findOne(
			{ steamIds: steamId, syncedAt: { $gte: new Date(now - LIVE_FRESH_MS) } },
			{ sort: { syncedAt: -1 } }
		);
	if (live) {
		return {
			from: "live",
			map: text(live.map),
			server: text(live.label) ?? text(live._id),
		};
	}
	const session = await db
		.collection<{ map?: unknown; serverId?: unknown }>(RUN_SESSIONS)
		.findOne(
			{ steamId, syncedAt: { $gte: new Date(now - SESSION_FRESH_MS) } },
			{ sort: { syncedAt: -1 } }
		);
	return session
		? { from: "session", map: text(session.map), server: text(session.serverId) }
		: null;
}
