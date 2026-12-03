import { type CommunityStat, communityCounterKey } from "@renown/game-data";
import type { Db, UpdateFilter } from "mongodb";

import { forgetCommunityBoards } from "./community-goals-board";
import {
	COMMUNITY_MARKS,
	COMMUNITY_MERC_TALLIES,
	COMMUNITY_TALLIES,
	communityHourOf,
	type StoredMark,
	type StoredTally,
} from "./community-goals-model";
import { upsertOnce } from "./lib/mongo-once";
import { whole } from "./lib/stored-values";

// Counting for community goals: what each accepted sync and duty punch adds
// to this hour's community tally and the merc's own (see
// community-goals-model.ts for the collections).

/**
 * The plugin's stats that are community stats, and the most one sync can add
 * to each. The caps only matter when a merc's first counted sync carries
 * stats from before (a new server, or a reset): those count up to the cap.
 */
const SYNC_STAT_CAPS: Readonly<Partial<Record<CommunityStat, number>>> = {
	backstabs: 500,
	bombResets: 100,
	bossDamage: 2_000_000,
	buildingsDestroyed: 300,
	creditsCollected: 60_000,
	giantsKilled: 150,
	headshots: 1000,
	missionsCompleted: 3,
	revives: 150,
	robotsKilled: 2000,
	sentryBustersDestroyed: 30,
	tanksDestroyed: 20,
	wavesCleared: 25,
};

const SYNC_STATS = Object.keys(SYNC_STAT_CAPS) as CommunityStat[];

/**
 * What a sync adds: each community stat's growth since the last counted
 * report from the same game server. A stat that went down was reset, so
 * all of it is new. Each is capped (see SYNC_STAT_CAPS).
 */
export function communitySyncDeltas(
	before: Readonly<Record<string, unknown>> | null | undefined,
	after: Readonly<Record<string, unknown>>
): Partial<Record<CommunityStat, number>> {
	const deltas: Partial<Record<CommunityStat, number>> = {};
	for (const stat of SYNC_STATS) {
		const now = whole(after[stat]);
		const then = whole(before?.[stat]);
		const grown = now >= then ? now - then : now;
		const capped = Math.min(grown, SYNC_STAT_CAPS[stat] ?? 0);
		if (capped > 0) {
			deltas[stat] = capped;
		}
	}
	return deltas;
}

/** Counter keys for some counts: whole community, scoped and by class. */
export function communityCountKeys(
	counts: Partial<Record<CommunityStat, number>>,
	where: {
		missionId?: string | null;
		playedClass?: string | null;
		playlistId?: string | null;
	}
): Record<string, number> {
	const keys: Record<string, number> = {};
	const scopes = [where.missionId, where.playlistId].filter(
		(scope): scope is string => typeof scope === "string" && scope.length > 0
	);
	for (const [stat, value] of Object.entries(counts) as [
		CommunityStat,
		number,
	][]) {
		if (!(value > 0)) {
			continue;
		}
		const played = where.playedClass ?? undefined;
		for (const scope of [undefined, ...scopes]) {
			keys[communityCounterKey(stat, scope)] = value;
			if (played) {
				keys[communityCounterKey(stat, scope, played)] = value;
			}
		}
	}
	return keys;
}

/** A field name MongoDB takes for a counter key. */
function safeKey(key: string): boolean {
	return (
		key.length > 0 &&
		key.length <= 160 &&
		!key.includes(".") &&
		!key.startsWith("$")
	);
}

/** Adds counts to this hour's community tally and the merc's. */
export async function addCommunityCounts(
	db: Db,
	steamId: string,
	counts: Readonly<Record<string, number>>,
	now: Date
): Promise<void> {
	const inc: Record<string, number> = {};
	for (const [key, value] of Object.entries(counts)) {
		if (safeKey(key) && Number.isFinite(value) && value > 0) {
			inc[`counts.${key}`] = value;
		}
	}
	if (Object.keys(inc).length === 0) {
		return;
	}
	const hour = new Date(communityHourOf(now.getTime()));
	const hourKey = hour.toISOString();
	// Counter keys are not known ahead, so the update is typed loosely.
	const community = {
		$inc: inc,
		$setOnInsert: { at: hour },
	} as UpdateFilter<StoredTally>;
	const mine = {
		$inc: inc,
		$setOnInsert: { at: hour, steamId },
	} as UpdateFilter<StoredTally>;
	await upsertOnce(() =>
		db
			.collection<StoredTally>(COMMUNITY_TALLIES)
			.updateOne({ _id: hourKey }, community, { upsert: true })
	);
	await upsertOnce(() =>
		db
			.collection<StoredTally>(COMMUNITY_MERC_TALLIES)
			.updateOne({ _id: `${steamId}:${hourKey}` }, mine, { upsert: true })
	);
	forgetCommunityBoards();
}

/** What one accepted server sync reports for the community. */
export interface CommunitySyncReport {
	/** Contracts the sync's answer paid: each is paid once in all. */
	contractsCompleted: number;
	/** 1 when this sync punched the merc's daily duty card. */
	dutyPunches: number;
	missionId: string | null;
	playedClass: string | null;
	playlistId: string | null;
	sequence: number;
	serverId: string;
	stats: Readonly<Record<string, number>>;
	steamId: string;
}

/**
 * Counts an accepted sync: the stats new since the last counted report
 * from that game server (`previous` is what the server reported before
 * this sync, for a merc counted for the first time), the contracts it paid
 * and the duty punch. Returns the counts added.
 */
export async function tallyCommunitySync(
	db: Db,
	report: CommunitySyncReport,
	previous: Readonly<Record<string, unknown>> | null,
	now: Date
): Promise<Record<string, number>> {
	const marks = db.collection<StoredMark>(COMMUNITY_MARKS);
	const _id = `${report.serverId}:${report.steamId}`;
	const mark = await marks.findOne({ _id });
	let deltas: Partial<Record<CommunityStat, number>> = {};
	if (!mark || mark.sequence < report.sequence) {
		const stats: Record<string, number> = {};
		for (const stat of SYNC_STATS) {
			stats[stat] = whole(report.stats[stat]);
		}
		let moved = false;
		if (mark) {
			// Only the request that still sees the mark it read moves it.
			const result = await marks.updateOne(
				{ _id, sequence: mark.sequence },
				{ $set: { at: now, sequence: report.sequence, stats } }
			);
			moved = result.modifiedCount === 1;
		} else {
			try {
				await marks.insertOne({
					_id,
					at: now,
					sequence: report.sequence,
					stats,
				});
				moved = true;
			} catch {
				// Another sync made the mark first and counted it.
				moved = false;
			}
		}
		if (moved) {
			deltas = communitySyncDeltas(mark ? mark.stats : previous, report.stats);
		}
	}
	if (report.contractsCompleted > 0) {
		deltas.contractsCompleted = report.contractsCompleted;
	}
	if (report.dutyPunches > 0) {
		deltas.dutyPunches = report.dutyPunches;
	}
	const counts = communityCountKeys(deltas, {
		missionId: report.missionId,
		playedClass: report.playedClass,
		playlistId: report.playlistId,
	});
	await addCommunityCounts(db, report.steamId, counts, now);
	return counts;
}

/** A daily duty punch from the site. */
export async function tallyCommunityPunch(
	db: Db,
	steamId: string,
	now: Date
): Promise<void> {
	await addCommunityCounts(db, steamId, { dutyPunches: 1 }, now);
}
