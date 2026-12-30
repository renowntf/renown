import type { Db } from "mongodb";

import { JOIN_SETTLE_MS } from "./matchmaking";
import { PARTIES } from "./party-rules";

// When each member's game client joined the server the queue sent their
// party to: PartyMember `arrivedAt` in the party answer. It is kept on the
// party document for the party's current match, so it lasts the whole
// mission, not only while the queue ticket holds the slot (JOIN_SETTLE_MS
// after the arrival). Only these functions write it; a party save leaves it
// alone (party-store.ts).
//
// Set: the game server's arrival call (Queue `arrived`), for a ticket of
// the party whose slot on that server is ready and held. Reset: the party
// leaving the queue or being matched again (queue-tickets.ts,
// queue-seats.ts), a member leaving the party (their entry), the party
// going (the document goes), and the end of the mission or a member leaving
// the server, which the server's live match report says (routes/live.ts).

/** A party's arrivals on its current match. */
export interface StoredPartyArrivals {
	/**
	 * When each member's game client joined, by Steam ID. Null for a member
	 * who left the party or the server since.
	 */
	at: Record<string, Date | null>;
	/**
	 * The run the server's live report showed once the party was there, so
	 * a report of another run means the mission ended. Null until a report
	 * came.
	 */
	runId: string | null;
	/** The members a live report listed on the server at least once. */
	seen: string[];
	/** The server the queue sent the party to. */
	serverId: string;
}

/** What a party document holds of its arrivals. */
interface ArrivalsDocument {
	_id: string;
	arrivals?: StoredPartyArrivals | null;
	memberIds: string[];
}

/** At most this many parties hold arrivals on one server: a full one. */
const PARTIES_PER_SERVER = 10;

function parties(db: Db) {
	return db.collection<ArrivalsDocument>(PARTIES);
}

/** The field of one member's arrival time. */
function entry(steamId: string): `arrivals.at.${string}` {
	return `arrivals.at.${steamId}`;
}

/**
 * The party an arrival counts for: the one the ticket was queued for, or
 * for a ticket without a party (a player alone), their party of one. Null
 * when the player is not a member of it.
 */
async function arrivalParty(
	db: Db,
	partyId: string | null,
	steamId: string
): Promise<ArrivalsDocument | null> {
	if (partyId) {
		return await parties(db).findOne({ _id: partyId, memberIds: steamId });
	}
	const own = await parties(db).findOne({ memberIds: steamId });
	return own?.memberIds.length === 1 ? own : null;
}

/**
 * Notes that a member's game client joined `serverId` at `at`. The caller
 * checked the ticket: it is the party's, and its slot there is ready and
 * held. A member who arrived before keeps the first time; an arrival on
 * another server than the record's starts a new record.
 */
export async function recordArrival(
	db: Db,
	arrival: {
		at: Date;
		partyId: string | null;
		serverId: string;
		steamId: string;
	}
): Promise<void> {
	const { at, serverId, steamId } = arrival;
	const party = await arrivalParty(db, arrival.partyId, steamId);
	if (!party) {
		return;
	}
	/** Joins the record of this server, unless the member is in it. */
	const join = async () =>
		(
			await parties(db).updateOne(
				{
					_id: party._id,
					"arrivals.serverId": serverId,
					[entry(steamId)]: null,
					memberIds: steamId,
				},
				{ $set: { [entry(steamId)]: at } }
			)
		).matchedCount > 0;
	/** Starts a record of this server, unless there is one. */
	const start = async () =>
		(
			await parties(db).updateOne(
				{
					_id: party._id,
					"arrivals.serverId": { $ne: serverId },
					memberIds: steamId,
				},
				{
					$set: {
						arrivals: {
							at: { [steamId]: at },
							runId: null,
							seen: [],
							serverId,
						},
					},
				}
			)
		).matchedCount > 0;
	// Another member's first arrival can start the record between the two
	// writes: then this one joins it.
	if (!((await join()) || (await start()))) {
		await join();
	}
}

/**
 * Forgets the arrivals of a party that left the queue or its match, or was
 * matched again. `partyId` null is a player alone: their party of one.
 */
export async function clearArrivals(
	db: Db,
	partyId: string | null,
	steamIds: readonly string[]
): Promise<void> {
	const ids = partyId
		? [partyId]
		: (
				await parties(db)
					.find({ memberIds: { $in: [...steamIds] } })
					.limit(steamIds.length)
					.toArray()
			)
				.filter((party) => party.memberIds.length === 1)
				.map((party) => party._id);
	await Promise.all(
		ids.map((_id) =>
			parties(db).updateOne(
				{ _id, arrivals: { $ne: null } },
				{ $set: { arrivals: null } }
			)
		)
	);
}

/** Forgets the arrivals of members who left the party. */
export async function dropArrivals(
	db: Db,
	partyId: string,
	steamIds: readonly string[]
): Promise<void> {
	if (steamIds.length === 0) {
		return;
	}
	await parties(db).updateOne(
		{ _id: partyId, arrivals: { $ne: null } },
		{ $set: Object.fromEntries(steamIds.map((id) => [entry(id), null])) }
	);
}

/** The party's arrivals as stored, or null. */
export async function readArrivals(
	db: Db,
	partyId: string
): Promise<StoredPartyArrivals | null> {
	const party = await parties(db).findOne(
		{ _id: partyId },
		{ projection: { arrivals: 1 } }
	);
	return party?.arrivals ?? null;
}

/**
 * Each member's arrival time as the party answer shows it (ISO 8601, UTC),
 * by Steam ID. Only members of the party, and only arrivals since they
 * joined it. Nothing while the reader's own ticket holds a slot on another
 * server than the record's: that is a newer match.
 */
export function arrivalTimes(
	arrivals: StoredPartyArrivals | null,
	members: readonly { joinedAt: Date; steamId: string }[],
	matchServerId: string | null
): ReadonlyMap<string, string> {
	const times = new Map<string, string>();
	if (!arrivals || (matchServerId && arrivals.serverId !== matchServerId)) {
		return times;
	}
	for (const member of members) {
		const at = arrivals.at[member.steamId];
		if (
			at instanceof Date &&
			Number.isFinite(at.getTime()) &&
			at.getTime() >= member.joinedAt.getTime()
		) {
			times.set(member.steamId, at.toISOString());
		}
	}
	return times;
}

/** What a server's live match report tells about the mercs on it. */
export interface ArrivalReport {
	phase: "setup" | "wave" | "won" | "lost";
	/** The run on the server; empty when the plugin has none. */
	runId: string;
	serverId: string;
	/** The human players on the server, by Steam ID. */
	steamIds: readonly string[];
}

/** How a live report changes a party's arrivals. */
export type ArrivalsChange =
	| { ended: true }
	| {
			ended: false;
			/** Members who left the server: their arrival goes. */
			left: string[];
			runId: string | null;
			seen: string[];
	  };

/** The map of a run id, "<map>-<Unix time>", or null for another form. */
function mapOfRun(runId: string): string | null {
	return /^(.+)-\d{10}$/.exec(runId)?.[1] ?? null;
}

/**
 * Whether the report is of the party's mission started over by a vote or a
 * reset: the plugin gives it a new run id as its first wave starts (#489),
 * on the same map. A run that is new for another reason starts in setup.
 */
function isMissionAgain(runId: string, report: ArrivalReport): boolean {
	const map = mapOfRun(runId);
	return (
		map !== null && report.phase === "wave" && map === mapOfRun(report.runId)
	);
}

/**
 * A party's arrivals after a live report of its server, or null when the
 * report changes nothing. The mission ended when the report is of another
 * run than the one the party was in (their mission started over is not
 * another one, isMissionAgain), or says that run was won. A member
 * who arrived left the server when the report no longer lists them after
 * it did once, or JOIN_SETTLE_MS after the arrival (the time the queue
 * gives a merc to pick a team). A won run the party only came in at the
 * end of is not theirs: they wait for the next one.
 */
export function arrivalsAfterReport(
	arrivals: StoredPartyArrivals,
	report: ArrivalReport,
	now: number
): ArrivalsChange | null {
	const reportRun = report.runId || null;
	const again =
		arrivals.runId !== null &&
		arrivals.runId !== reportRun &&
		isMissionAgain(arrivals.runId, report);
	if (
		arrivals.runId &&
		reportRun &&
		!again &&
		(reportRun !== arrivals.runId || report.phase === "won")
	) {
		return { ended: true };
	}
	const known = again ? null : arrivals.runId;
	const runId = known ?? (report.phase === "won" ? null : reportRun);
	const on = new Set(report.steamIds);
	const arrived = Object.entries(arrivals.at).flatMap(([steamId, at]) =>
		at instanceof Date ? [{ at, steamId }] : []
	);
	const seen = [
		...new Set([
			...arrivals.seen,
			...arrived.flatMap(({ steamId }) => (on.has(steamId) ? [steamId] : [])),
		]),
	];
	const left = arrived
		.filter(
			({ at, steamId }) =>
				!on.has(steamId) &&
				(seen.includes(steamId) || now - at.getTime() >= JOIN_SETTLE_MS)
		)
		.map(({ steamId }) => steamId);
	if (
		runId === arrivals.runId &&
		left.length === 0 &&
		seen.length === arrivals.seen.length
	) {
		return null;
	}
	return { ended: false, left, runId, seen };
}

/**
 * Applies a server's live report to the arrivals of every party on it
 * (arrivalsAfterReport). A write is made only while the record is still
 * the one that was read: same server, same run.
 */
export async function settleArrivals(
	db: Db,
	report: ArrivalReport,
	now: number
): Promise<void> {
	const onServer = await parties(db)
		.find({ "arrivals.serverId": report.serverId })
		.limit(PARTIES_PER_SERVER)
		.toArray();
	await Promise.all(
		onServer.map(async ({ _id, arrivals }) => {
			const change = arrivals
				? arrivalsAfterReport(arrivals, report, now)
				: null;
			if (!(arrivals && change)) {
				return;
			}
			const same = {
				_id,
				"arrivals.runId": arrivals.runId,
				"arrivals.serverId": report.serverId,
			};
			await parties(db).updateOne(
				same,
				change.ended
					? { $set: { arrivals: null } }
					: {
							$set: {
								"arrivals.runId": change.runId,
								"arrivals.seen": change.seen,
								...Object.fromEntries(
									change.left.map((id) => [entry(id), null])
								),
							},
						}
			);
		})
	);
}
