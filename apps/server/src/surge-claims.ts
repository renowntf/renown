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

export const SURGE_CLAIMS = "renown_surge_claims";

/** A sync's report may reach the API this long after its event ended. */
export const SURGE_CLAIM_LATE_MS = 6 * 3_600_000;
/** The plugin pays one grant up to this much XP. */
const GRANT_XP_MAX = 1000;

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

/** Checks 7 and 8, and the payment. Answers the XP paid now. */
async function payClaim(
	db: Db,
	claim: SurgeClaim,
	merc: { serverId: string; steamId: string },
	now: Date
): Promise<number> {
	const collection = db.collection<StoredClaim>(SURGE_CLAIMS);
	const key = `${claim.id}:${merc.steamId}:${merc.serverId}:${claim.firstAt}`;
	const mine = await collection
		.find({ steamId: merc.steamId, surgeId: claim.id })
		.limit(200)
		.toArray();
	const before = mine.find((doc) => doc._id === key)?.accepted ?? 0;
	const elsewhere = mine.reduce(
		(sum, doc) => (doc._id === key ? sum : sum + doc.accepted),
		0
	);
	const room = Math.max(0, SURGE_BONUS_CAP[claim.kind] - elsewhere - before);
	const owed = Math.min(claim.xp - before, room);
	if (owed <= 0) {
		return 0;
	}
	const total = before + owed;
	const fields = {
		firstAt: new Date(claim.firstAt * 1000),
		lastAt: new Date(claim.lastAt * 1000),
		updatedAt: now,
	};
	// Only one report moves a total on; a second one at the same time pays nothing.
	const moved = mine.some((doc) => doc._id === key)
		? (
				await collection.updateOne(
					{ _id: key, accepted: before },
					{ $set: { accepted: total, ...fields } }
				)
			).modifiedCount === 1
		: await insertOnce(collection, key, {
				accepted: total,
				kind: claim.kind,
				serverId: merc.serverId,
				steamId: merc.steamId,
				surgeId: claim.id,
				...fields,
			});
	if (!moved) {
		return 0;
	}
	await owe(db, `${key}:${total}`, merc.steamId, claim.kind, owed, now);
	return owed;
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
 * Null when there were none or they cannot be settled now; that never costs
 * the merc the sync (a report is a running total, so the next sync tries
 * again).
 */
export function surgeSyncNews(
	sync: {
		mode: string;
		serverId: string;
		steamId: string;
		surges?: readonly SurgeClaim[];
	},
	now: Date
): Effect.Effect<SurgeClaimNews | null, never, Database> {
	const claims = sync.surges ?? [];
	if (claims.length === 0) {
		return Effect.succeed(null);
	}
	return Effect.gen(function* () {
		const database = yield* Database;
		const news = yield* database.run(async (db) =>
			settleSurgeClaims(
				db,
				claims,
				{ mode: sync.mode, serverId: sync.serverId, steamId: sync.steamId },
				await readSurgeSetup(db, now),
				now
			)
		);
		for (const dropped of news.dropped) {
			yield* Effect.logWarning(
				`Renown dropped surge XP (${dropped.reason}): event ${dropped.id}, server ${sync.serverId}, merc ${sync.steamId}`
			);
		}
		return news;
	}).pipe(
		Effect.catchCause(() =>
			Effect.logWarning("Renown could not settle surge XP").pipe(
				Effect.as(null)
			)
		)
	);
}
