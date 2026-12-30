import type {
	PlayerMissionPlayAnswer,
	PlayerMissionRun,
} from "@renown/game-data";
import type { Db } from "mongodb";

import { reportingRow } from "./private-server-store";
import {
	openRunOf,
	serverForParty,
	workshopBlock,
	workshopParty,
} from "./workshop-run-start";
import { type WorkshopRun, workshopRuns } from "./workshop-run-store";

// What the start button on a shared mission's page shows (#360). Everything
// is read from the database, so a refresh, another tab or a restart of the
// API shows the same run.

/** The merc's last run of this mission, for the minutes the page tells why it
 * is over. */
async function lastRun(
	db: Db,
	steamId: string,
	missionId: string,
	now: Date
): Promise<WorkshopRun | null> {
	const run = await workshopRuns(db).findOne(
		{ expiresAt: { $gt: now }, mercs: steamId, missionId, open: false },
		{ sort: { endedAt: -1 } }
	);
	return run ?? null;
}

function stateOf(run: WorkshopRun): PlayerMissionRun["state"] {
	if (run.ended !== null) {
		return "ended";
	}
	return run.loadedAt ? "ready" : "starting";
}

async function publicRun(
	db: Db,
	run: WorkshopRun,
	merc: { plays: boolean; steamId: string },
	now: Date
): Promise<PlayerMissionRun> {
	const state = stateOf(run);
	// Only the party of the run, and only once the server plays the mission:
	// before that they would join the map before it.
	const row =
		state === "ready" && merc.plays
			? await reportingRow(db, run._id, now)
			: undefined;
	return {
		canStop: run.ended === null && run.mercs[0] === merc.steamId,
		connectAddress: row?.connectAddress ?? null,
		ended: run.ended,
		missionId: run.missionId,
		server: run.label,
		startedAt: run.createdAt.toISOString(),
		state,
	};
}

export async function workshopPlayAnswer(
	db: Db,
	merc: { closed: string | null; plays: boolean; steamId: string },
	missionId: string,
	keepPublic: number,
	now: Date
): Promise<PlayerMissionPlayAnswer> {
	const party = await workshopParty(db, merc.steamId, now);
	const open = await openRunOf(db, party.mercs, now);
	const [blocked, server, last] = await Promise.all([
		merc.closed ?? workshopBlock(db, party, open, now),
		open ? null : serverForParty(db, party.mercs, keepPublic, now),
		open ? null : lastRun(db, merc.steamId, missionId, now),
	]);
	// A run of somebody else in the party is theirs to see, not this merc's.
	const run = open?.mercs.includes(merc.steamId) ? open : last;
	return {
		blocked,
		free: server !== null,
		party: party.mercs.length,
		run: run ? await publicRun(db, run, merc, now) : null,
	};
}
