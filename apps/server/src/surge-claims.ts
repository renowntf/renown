import {
	findSurge,
	type Surge,
	SURGE_BONUS_CAP,
	SURGE_CLOCK_SKEW_SECONDS,
	SURGE_EFFECTS,
	SURGE_LABELS,
	type SurgeKind,
} from "@renown/game-data";
import { Effect } from "effect";
import type { Db } from "mongodb";

import { type StoredXpGrant, XP_GRANTS } from "./birthday-records";
import { insertOnce } from "./lib/mongo-once";
import { Database } from "./services/database";
import { readSurgeSetup, type SurgeSetup } from "./surge-store";

// The XP check for surge events. A game server does not pay a Rush or Storm
// bonus itself: it reports what each merc earned in each event with the sync
// (`surges`), and the API pays it through the XP grant path (the same sync
// answer's `birthday.grants`) only when all of this holds:
//
//   1. the id is a real event: planned by the day's seed, or a stored Flash
//      Rush or admin start, and not cancelled;
//   2. the kind is that event's kind;
//   3. the first and last bonus fall inside the event's window, give or take
//      30 seconds of clock difference, and the first is not after the last;
//   4. the last bonus is not in the future (30 seconds again);
//   5. the event ended at most 6 hours before the sync (no late replays);
//   6. a Storm's bonus comes from an Expedition sync only;
//   7. one merc gets at most the event's cap (3000 XP for a Rush, 10000 for
//      a Storm), every server and report together;
//   8. a report is a running total for one merc, server, event and session
//      (`firstAt`): only the part not paid before is paid, so a replayed or
//      repeated report pays nothing.
//
// Anything else is dropped and logged, and never paid.
//
// A total moves on in the same write that says what is owed for it
// (`owing`). The grants are written after that, under ids made from the
// total. When that is cut short, the merc's next sync from any game server
// writes the rest, also one with no report in it.

export const SURGE_CLAIMS = "renown_surge_claims";

/** A sync's report may reach the API this long after its event ended. */
export const SURGE_CLAIM_LATE_MS = 6 * 3_600_000;
/** The plugin pays one grant up to this much XP. */
const GRANT_XP_MAX = 1000;
/** Tries when another sync of the same merc moves the total first. */
const TRIES = 4;

export interface SurgeClaim {
	/** Unix seconds of the first and last bonus in this session. */
	firstAt: number;
	id: string;
	kind: SurgeKind;
	lastAt: number;
	/** The running total of the bonus this session. */
	xp: number;
}

export interface SurgeClaimNews {
	dropped: { id: string; reason: string }[];
	paid: { id: string; xp: number }[];
}

interface StoredClaim {
	_id: string;
	accepted: number;
	firstAt: Date;
	kind: SurgeKind;
	lastAt: Date;
	/** The part of `accepted` whose grants may not all be written yet: the
	 *  total it came with and its XP. */
	owing?: { total: number; xp: number } | null;
	serverId: string;
	steamId: string;
	surgeId: string;
	updatedAt: Date;
}

/** Why a report cannot be paid, or null. Checks 1 to 6 above. */
export function surgeClaimProblem(
	claim: SurgeClaim,
	surge: Surge | null,
	mode: string,
	now: Date
): string | null {
	if (!surge) return "not a real event";
	if (surge.kind !== claim.kind) return "kind does not match the event";
	const skew = SURGE_CLOCK_SKEW_SECONDS * 1000;
	const start = Date.parse(surge.startsAt);
	const end = Date.parse(surge.endsAt);
	const first = claim.firstAt * 1000;
	const last = claim.lastAt * 1000;
	if (first > last) return "first bonus after the last";
	if (first < start - skew) return "bonus before the event started";
	if (last > end + skew) return "bonus after the event ended";
	if (last > now.getTime() + skew) return "bonus in the future";
	if (now.getTime() > end + SURGE_CLAIM_LATE_MS) return "report came too late";
	const modes: readonly string[] = SURGE_EFFECTS.overcharge.modes;
	if (claim.kind === "overcharge" && !modes.includes(mode)) {
		return "Storm bonus outside an Expedition";
	}
	return null;
}

/** Owes `xp` through the grant path, in grants the plugin pays whole. */
async function owe(
	db: Db,
	key: string,
	steamId: string,
	kind: SurgeKind,
	xp: number,
	now: Date
): Promise<void> {
	const parts = Math.ceil(xp / GRANT_XP_MAX);
	for (let part = 0; part < parts; part++) {
		const amount = Math.min(GRANT_XP_MAX, xp - part * GRANT_XP_MAX);
		await insertOnce(
			db.collection<StoredXpGrant>(XP_GRANTS),
			`surge:${key}:${part}`,
			{
				createdAt: now,
				label: SURGE_LABELS[kind],
				paidAt: null,
				paidBy: null,
				source: `surge-${kind}`,
				steamId,
				xp: amount,
			}
		);
	}
}

/** Writes the grants a claim's total still owes. Safe to run again. */
async function payOwing(
	db: Db,
	claim: Pick<StoredClaim, "_id" | "kind" | "owing" | "steamId">,
	now: Date
): Promise<void> {
	const { _id, kind, owing, steamId } = claim;
	if (!owing) {
		return;
	}
	await owe(db, `${_id}:${owing.total}`, steamId, kind, owing.xp, now);
	await db
		.collection<StoredClaim>(SURGE_CLAIMS)
		.updateOne({ _id, "owing.total": owing.total }, { $set: { owing: null } });
}

/** Checks 7 and 8, and the payment. Answers the XP paid now. */
async function payClaim(
	db: Db,
	claim: SurgeClaim,
	merc: { serverId: string; steamId: string },
	now: Date
): Promise<number> {
	const collection = db.collection<StoredClaim>(SURGE_CLAIMS);
	const { serverId, steamId } = merc;
	const { kind } = claim;
	const key = `${claim.id}:${steamId}:${serverId}:${claim.firstAt}`;
	for (let left = TRIES; left > 0; left--) {
		const mine = await collection
			.find({ steamId, surgeId: claim.id })
			.limit(200)
			.toArray();
		const stored = mine.find((doc) => doc._id === key);
		if (stored) {
			await payOwing(db, stored, now);
		}
		const before = stored?.accepted ?? 0;
		const elsewhere = mine.reduce(
			(sum, doc) => (doc._id === key ? sum : sum + doc.accepted),
			0
		);
		const room = Math.max(0, SURGE_BONUS_CAP[kind] - elsewhere - before);
		const owed = Math.min(claim.xp - before, room);
		if (owed <= 0) {
			return 0;
		}
		const total = before + owed;
		const fields = {
			accepted: total,
			firstAt: new Date(claim.firstAt * 1000),
			lastAt: new Date(claim.lastAt * 1000),
			owing: { total, xp: owed },
			updatedAt: now,
		};
		// Only one report moves a total on; another at the same time looks again
		// at what is left for it.
		const moved = stored
			? (
					await collection.updateOne(
						{ _id: key, accepted: before },
						{ $set: fields }
					)
				).matchedCount === 1
			: await insertOnce(collection, key, {
					kind,
					serverId,
					steamId,
					surgeId: claim.id,
					...fields,
				});
		if (moved) {
			await payOwing(db, { _id: key, kind, owing: fields.owing, steamId }, now);
			return owed;
		}
	}
	throw new Error("Other syncs kept moving the surge total");
}

/** Finishes what an earlier sync of this merc, from any game server, owed
 *  and did not write. */
export async function finishSurgeClaims(
	db: Db,
	steamId: string,
	now: Date
): Promise<void> {
	const unfinished = await db
		.collection<StoredClaim>(SURGE_CLAIMS)
		.find({ owing: { $ne: null }, steamId })
		.toArray();
	for (const claim of unfinished) {
		await payOwing(db, claim, now);
	}
}

/**
 * Settles a sync's surge reports: each one is checked, and the part not
 * paid before is owed through the XP grant path. Dropped ones come back
 * with the reason, for the log and the game server's console.
 */
export async function settleSurgeClaims(
	db: Db,
	claims: readonly SurgeClaim[],
	merc: { mode: string; serverId: string; steamId: string },
	setup: SurgeSetup,
	now: Date
): Promise<SurgeClaimNews> {
	const news: SurgeClaimNews = { dropped: [], paid: [] };
	for (const claim of claims) {
		if (claim.xp <= 0) continue;
		const surge = findSurge(
			claim.id,
			new Date(claim.firstAt * 1000),
			setup.config,
			setup.overrides
		);
		const problem = surgeClaimProblem(claim, surge, merc.mode, now);
		if (problem) {
			news.dropped.push({ id: claim.id, reason: problem });
			continue;
		}
		const xp = await payClaim(db, claim, merc, now);
		if (xp > 0) news.paid.push({ id: claim.id, xp });
	}
	return news;
}

/**
 * The surge part of a sync: settles its reports and logs each dropped one.
 * Null when there were none. When it fails, the sync asks for the next one
 * early: a report is a running total, so that one tries again.
 */
export function surgeSyncNews(
	sync: {
		mode: string;
		serverId: string;
		steamId: string;
		surges?: readonly SurgeClaim[];
	},
	now: Date
) {
	const { mode, serverId, steamId, surges: claims = [] } = sync;
	return Effect.gen(function* () {
		const database = yield* Database;
		const news = yield* database.run(async (db) => {
			await finishSurgeClaims(db, steamId, now);
			return claims.length === 0
				? null
				: settleSurgeClaims(
						db,
						claims,
						{ mode, serverId, steamId },
						await readSurgeSetup(db, now),
						now
					);
		});
		for (const dropped of news?.dropped ?? []) {
			yield* Effect.logWarning(
				`Renown dropped surge XP (${dropped.reason}): event ${dropped.id}, server ${serverId}, merc ${steamId}`
			);
		}
		return news;
	});
}
