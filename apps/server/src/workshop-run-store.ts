import { randomInt } from "node:crypto";
import { isPlayerMissionServerName } from "@renown/game-data";
import { Effect } from "effect";
import type { Db } from "mongodb";

import { heldCrew } from "./matchmaking";
import type { StoredQueueTicket } from "./matchmaking-model";
import { PRIVATE_SERVERS, type ServerReport } from "./private-server-store";
import {
	holdServerAccess,
	readOwnedAccess,
	readServerAccess,
	releaseServerAccess,
	type ServerAccess,
} from "./server-access-store";
import { Database } from "./services/database";
import type { WorkshopReport } from "./workshop-report-schema";

// Mission workshop missions on Renown servers (#360). A party starts a
// shared mission from its page; one server is theirs for that run. One
// document per server, and the server's private flag
// (server-access-store.ts) follows it. A run goes through these steps:
//   1. Open. A free server is taken (workshop-run-start.ts), or the one the
//      party is on.
//   2. Told. The next heartbeat is answered with the order, unless somebody
//      else got there first.
//   3. Loaded. The game server fetched the file
//      (routes/player-mission-play.ts), where the mission has to be shared
//      still, and says TF2 took it. Only now does the party see the address.
//   4. Over: won, stopped, refused, failed or left alone. The page tells why
//      for some minutes. The server stays private until it is off the
//      mission, so the queue seats nobody in the rest of such a run.
// Everything on it is worth nothing (workshop-run-guard.ts), because anyone
// can make an easy mission. The plugin's side is renown/player_mission.inc.
// See docs/internal/workshop-missions.md.

export const WORKSHOP_RUNS = "renown_workshop_runs";
export const HEARTBEATS = "renown_server_heartbeats";
export const TICKETS = "renown_queue_tickets";

const MINUTE = 60_000;
/** An order the server did not carry out by then is given up. */
export const WORKSHOP_LOAD_MS = 4 * MINUTE;
/** The loaded server waits this long for its first merc. */
export const WORKSHOP_WAIT_MS = 10 * MINUTE;
/** And this long once every merc is gone. */
export const WORKSHOP_EMPTY_MS = 3 * MINUTE;
/** The page tells how a run ended for this long. */
export const WORKSHOP_ENDED_MS = 10 * MINUTE;
/** A server that is told to stop has this long to leave the mission. */
export const WORKSHOP_CLOSE_MS = 15 * MINUTE;
/** `lastUsedAt` is written again only once it is this old. */
const USED_EVERY_MS = MINUTE;

const ORDER_LETTERS = "abcdefghijklmnopqrstuvwxyz0123456789";
const ORDER_LENGTH = 12;

export interface WorkshopRun {
	/** The game server: one run each. */
	_id: string;
	createdAt: Date;
	/** Why it is over, in words for the page. Null while it goes on. Set on an
	 * open run while its server still has to leave the mission. */
	ended: string | null;
	endedAt: Date | null;
	/** MongoDB removes an ended run after this. Null while it is open. */
	expiresAt: Date | null;
	/** When the game server got the mission's file: from now on its reports
	 * count for nothing. */
	fetchedAt: Date | null;
	/** Mercs of the party who were on the server as it was taken, at most. */
	here: number;
	label: string;
	/** When the game server said TF2 took the mission. */
	loadedAt: Date | null;
	lastUsedAt: Date | null;
	map: string;
	/** The party, its leader first. Only they may join. */
	mercs: string[];
	missionId: string;
	open: boolean;
	/** Names this run to the game server. */
	order: string;
	/** When the game server was first answered with the order. */
	toldAt: Date | null;
	/** When the first merc was on the loaded server. */
	usedAt: Date | null;
}

/** The order in a heartbeat's answer. */
export interface WorkshopOrder {
	id: string;
	map: string;
	order: string;
}

export const workshopRuns = (db: Db) =>
	db.collection<WorkshopRun>(WORKSHOP_RUNS);

export const ensureWorkshopRunIndexes = Effect.gen(function* () {
	const database = yield* Database;
	yield* database.run(async (db) => {
		// No merc is in two open runs, whatever two requests at once do.
		await workshopRuns(db).createIndex(
			{ mercs: 1 },
			{ partialFilterExpression: { open: true }, unique: true }
		);
		await workshopRuns(db).createIndex(
			{ expiresAt: 1 },
			{ expireAfterSeconds: 0 }
		);
	});
}).pipe(Effect.ignore);

export function newWorkshopOrder(): string {
	return Array.from(
		{ length: ORDER_LENGTH },
		() => ORDER_LETTERS[randomInt(ORDER_LETTERS.length)]
	).join("");
}

/** The name a run has in the server's access record. */
export const workshopOwner = (run: Pick<WorkshopRun, "order">): string =>
	`workshop:${run.order}`;

export const workshopAccess = (
	run: Pick<WorkshopRun, "mercs">
): ServerAccess => ({ allow: run.mercs, private: true });

/** Closes an open run and makes its server public again. Twice is harmless. */
export async function endWorkshopRun(
	db: Db,
	run: WorkshopRun,
	ended: string,
	now: Date
): Promise<WorkshopRun> {
	const fields = {
		ended: run.ended ?? ended,
		endedAt: run.endedAt ?? now,
		expiresAt: new Date(now.getTime() + WORKSHOP_ENDED_MS),
		open: false,
	};
	const written = await workshopRuns(db).updateOne(
		{ _id: run._id, open: true, order: run.order },
		{ $set: fields }
	);
	// When this write is lost, the next heartbeat finds an owner with no run
	// and opens the server (settleHeartbeat in private-server-store.ts).
	if (written.matchedCount > 0) {
		await releaseServerAccess(db, run._id, workshopOwner(run), now);
	}
	return { ...run, ...fields };
}

/** The party's leader stops the run. */
export async function stopWorkshopRun(
	db: Db,
	run: WorkshopRun,
	now: Date
): Promise<void> {
	const ended = "Your party's leader stopped it.";
	if (!run.toldAt) {
		await endWorkshopRun(db, run, ended, now);
		return;
	}
	// The server hears it with its next heartbeat (settleWorkshopRun).
	await workshopRuns(db).updateOne(
		{ _id: run._id, ended: null, open: true, order: run.order },
		{ $set: { ended, endedAt: now } }
	);
}

/** An admin sets the server's access by hand: that wins over a run. */
export async function dropWorkshopRunOn(
	db: Db,
	serverId: string,
	now: Date
): Promise<void> {
	const run = await workshopRuns(db).findOne({ _id: serverId, open: true });
	if (run) {
		await endWorkshopRun(db, run, "Staff took the server back.", now);
	}
}

/** The mission is not shared any more: its maker or staff took it back. */
export const WORKSHOP_GONE = "The mission is not shared any more.";

/** Notes that the game server got the mission's file. */
export async function noteWorkshopFetch(
	db: Db,
	run: WorkshopRun,
	now: Date
): Promise<void> {
	await workshopRuns(db).updateOne(
		{ _id: run._id, open: true, order: run.order },
		{ $set: { fetchedAt: run.fetchedAt ?? now } }
	);
}

/** The run a game server's order names, while it goes on. */
export async function openWorkshopRun(
	db: Db,
	serverId: string,
	order: string
): Promise<WorkshopRun | null> {
	return (
		(await workshopRuns(db).findOne({
			_id: serverId,
			ended: null,
			open: true,
			order,
		})) ?? null
	);
}

/** What a heartbeat says for the rules here. */
export type WorkshopServerReport = ServerReport & {
	/** Missing: the plugin is an older one, or it just started and does not
	 * know yet that this API reads the field. */
	playsWorkshop?: boolean;
	workshop?: WorkshopReport;
};

/** Whether the queue or a Pass holder has the server. */
async function isPromised(
	db: Db,
	serverId: string,
	now: Date
): Promise<boolean> {
	const [ticket, claim] = await Promise.all([
		db.collection<StoredQueueTicket>(TICKETS).findOne({
			"match.expiresAt": { $gt: now },
			"match.serverId": serverId,
		}),
		db.collection(PRIVATE_SERVERS).findOne({ serverId }),
	]);
	return Boolean(ticket ?? claim);
}

const sentence = (text: string): string =>
	text.endsWith(".") ? text : `${text}.`;

/** Why the server says its run is done, or null while it goes on. */
function reportedEnd(
	run: WorkshopRun,
	{ playsWorkshop, workshop: report }: WorkshopServerReport
): string | null {
	if (report?.order !== run.order) {
		// A plugin that just reloaded still has the run, and says so in its
		// next heartbeat.
		return run.loadedAt && playsWorkshop !== undefined
			? "The server restarted, so the run is over."
			: null;
	}
	if (report.state === "failed") {
		return `The server could not start the mission: ${sentence(report.reason || "it did not say why")}`;
	}
	if (report.state === "over") {
		return report.reason
			? `The run is over: ${sentence(report.reason)}`
			: "The run is over.";
	}
	return null;
}

/** Why the run is out of time, or null. */
function timeIsUp(run: WorkshopRun, used: boolean, now: Date): string | null {
	const at = now.getTime();
	if (!run.loadedAt) {
		return at - run.createdAt.getTime() > WORKSHOP_LOAD_MS
			? "The server took too long to load the mission. Start it again."
			: null;
	}
	const quietMs = at - (run.lastUsedAt ?? run.loadedAt).getTime();
	return !used && quietMs > (run.usedAt ? WORKSHOP_EMPTY_MS : WORKSHOP_WAIT_MS)
		? "Nobody was on the server any more, so it is back with the others."
		: null;
}

/** What a heartbeat changes on an open run. */
function heardFields(
	run: WorkshopRun,
	ready: boolean,
	used: boolean,
	now: Date
): Partial<Omit<WorkshopRun, "_id">> {
	const fields: Partial<Omit<WorkshopRun, "_id">> = {};
	if (!run.toldAt) {
		fields.toldAt = now;
	}
	if (ready && !run.loadedAt) {
		fields.loadedAt = now;
	}
	if (used && (ready || run.loadedAt)) {
		if (!run.usedAt) {
			fields.usedAt = now;
		}
		const last = run.lastUsedAt?.getTime() ?? 0;
		if (now.getTime() - last > USED_EVERY_MS) {
			fields.lastUsedAt = now;
		}
	}
	return fields;
}

/** The server's access record says the party's list. */
async function keepAccess(
	db: Db,
	run: WorkshopRun,
	now: Date
): Promise<ServerAccess> {
	const owner = workshopOwner(run);
	const before = await readOwnedAccess(db, run._id);
	if (before.owner !== owner) {
		// Staff may have taken the server back since this heartbeat read the run.
		const { order } = run;
		const goesOn = await workshopRuns(db).findOne({
			_id: run._id,
			open: true,
			order,
		});
		if (!goesOn) {
			return await readServerAccess(db, run._id);
		}
	}
	return await holdServerAccess(db, before, run.mercs, owner, now);
}

/** Whether a run that is over has to wait for its server to leave it. */
const leavesLater = (
	run: WorkshopRun,
	report: WorkshopServerReport,
	now: Date
): boolean =>
	isPlayerMissionServerName(report.missionId) &&
	now.getTime() - (run.endedAt ?? now).getTime() <= WORKSHOP_CLOSE_MS;

/**
 * How many mercs may be on the server before it hears of the order. On the
 * party's own server the rest of the party may walk in too (#891); the game
 * server itself refuses the order when one of them is not in the party.
 */
function mercsBeforeOrder(run: WorkshopRun): number {
	return run.here > 0 ? Math.max(run.here, run.mercs.length) : 0;
}

/**
 * Applies the rules to a server's run in its own heartbeat, whose answer
 * carries the order. Null when it has none, or none any more. Without an
 * order the answer tells the server to stop.
 */
export async function settleWorkshopRun(
	db: Db,
	serverId: string,
	report: WorkshopServerReport,
	now: Date
): Promise<{ access: ServerAccess; workshop: WorkshopOrder | null } | null> {
	const run = await workshopRuns(db).findOne({ _id: serverId, open: true });
	if (!run) {
		return null;
	}
	const players = Math.trunc(report.players);
	const used = players > 0 || heldCrew(report, now.getTime()).length > 0;
	const ended =
		run.ended ??
		reportedEnd(run, report) ??
		(!run.toldAt &&
		(players > mercsBeforeOrder(run) || (await isPromised(db, serverId, now)))
			? "Somebody else got to the server first. Start it again."
			: null) ??
		timeIsUp(run, used, now);
	if (ended) {
		if (!leavesLater(run, report, now)) {
			await endWorkshopRun(db, run, ended, now);
			return null;
		}
		await workshopRuns(db).updateOne(
			{ _id: serverId, ended: null, open: true, order: run.order },
			{ $set: { ended, endedAt: now } }
		);
		return { access: await keepAccess(db, run, now), workshop: null };
	}
	const ready =
		report.workshop?.order === run.order && report.workshop.state === "ready";
	const fields = heardFields(run, ready, used, now);
	if (Object.keys(fields).length > 0) {
		await workshopRuns(db).updateOne(
			{ _id: serverId, open: true, order: run.order },
			{ $set: fields }
		);
	}
	return {
		access: await keepAccess(db, run, now),
		workshop: { id: run.missionId, map: run.map, order: run.order },
	};
}
