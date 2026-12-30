import {
	awardHonors,
	currentServerId,
	HONOR_SETTLE_DELAY_MS,
	type HonorEntry,
	type HonorHolder,
	type HonorRules,
	type HonorsAnswer,
	honorDayRange,
	honorDaysToSettle,
	honorsHeldBy,
	honorXpPercent,
	isServerRegionId,
	lastHonorDay,
	locationRegion,
	type ServerRegionId,
} from "@renown/game-data";
import type { Db } from "mongodb";

import { BIRTHDAY_CAKE, DAY, type StoredSlice } from "./birthday-records";
import { insertOnce } from "./lib/mongo-once";
import { isRecord, whole } from "./lib/stored-values";
import { RUN_ROW_LIMIT, RUN_SESSIONS, TtlCache } from "./run-stats";
import { staffBansInForce } from "./staff-ban-store";

// Daily honours and region Warlords (rules in game-data honors.ts). One
// document per settled UTC day in `renown_honor_days`, keyed by the day, with
// everybody who holds a title after it. It is written once, in one insert: a
// second run, a second process and a restart all find it there, and a run cut
// short has written nothing. A day counts the run rows last reported in it
// (`renown_run_sessions`) and the birthday cake given in it. A merc with a ban
// in force when the day is settled counts for nothing and keeps no title.
//
// The game server syncs and GET /api/renown/honors run the job; no timer.

export const HONOR_DAYS = "renown_honor_days";

const SETTLE_EVERY_MS = 60_000;
const HOLDERS_TTL_MS = 30_000;

export interface StoredHonorDay {
	/** "2026-12-29", a UTC day. */
	_id: string;
	holders: HonorHolder[];
	/** Mercs who played or gave a gift that day, for the log. */
	mercs: number;
	settledAt: Date;
}

/**
 * The region of every server that says where it runs, by current id. A server
 * on no known location can name its region for the honours alone: a location
 * would also hold it to the ping limits of the queue.
 */
async function serverRegions(db: Db): Promise<Map<string, ServerRegionId>> {
	const servers = await db
		.collection("renown_server_heartbeats")
		.find({}, { projection: { honorRegion: 1, location: 1, serverId: 1 } })
		.toArray();
	const regions = new Map<string, ServerRegionId>();
	for (const { honorRegion, location, serverId } of servers) {
		const region =
			locationRegion(location) ??
			(isServerRegionId(honorRegion) ? honorRegion : null);
		if (region && typeof serverId === "string") {
			regions.set(currentServerId(serverId), region);
		}
	}
	return regions;
}

/** What each merc did in one UTC day. */
async function readHonorEntries(db: Db, day: string): Promise<HonorEntry[]> {
	const { end, start } = honorDayRange(day);
	const within = { $gte: start, $lt: end };
	const [regions, runs, slices] = await Promise.all([
		serverRegions(db),
		db
			.collection(RUN_SESSIONS)
			.find(
				// Not the runs a cheat was used in (#485).
				{ invalid: { $ne: true }, syncedAt: within },
				{
					projection: {
						displayName: 1,
						healing: 1,
						mode: 1,
						robots: 1,
						"scoreboard.creditsCollected": 1,
						"scoreboard.giantsKilled": 1,
						"scoreboard.points": 1,
						"scoreboard.tanksDestroyed": 1,
						serverId: 1,
						steamId: 1,
						syncedAt: 1,
						wavesCompleted: 1,
					},
				}
			)
			.limit(RUN_ROW_LIMIT)
			.toArray(),
		db
			.collection<StoredSlice>(BIRTHDAY_CAKE)
			.find({ at: within })
			.limit(RUN_ROW_LIMIT)
			.toArray(),
	]);
	const played = runs.flatMap((row): HonorEntry[] => {
		if (typeof row.steamId !== "string" || !(row.syncedAt instanceof Date)) {
			return [];
		}
		const board = isRecord(row.scoreboard) ? row.scoreboard : {};
		return [
			{
				at: row.syncedAt.getTime(),
				counts: {
					credits: whole(board.creditsCollected),
					expeditionWaves:
						row.mode === "expedition" && Array.isArray(row.wavesCompleted)
							? row.wavesCompleted.length
							: 0,
					giants: whole(board.giantsKilled),
					healing: whole(row.healing),
					points: whole(board.points),
					robots: whole(row.robots),
					tanks: whole(board.tanksDestroyed),
				},
				displayName: typeof row.displayName === "string" ? row.displayName : "",
				region:
					typeof row.serverId === "string"
						? (regions.get(currentServerId(row.serverId)) ?? null)
						: null,
				steamId: row.steamId,
			},
		];
	});
	const given = slices.map(
		(slice): HonorEntry => ({
			at: slice.at.getTime(),
			counts: { gifts: 1 },
			displayName: slice.fromName,
			region: null,
			steamId: slice.fromSteamId,
		})
	);
	return [...played, ...given];
}

/** The newest settled day, or null before the first one. */
async function newestHonorDay(db: Db): Promise<StoredHonorDay | null> {
	const [newest] = await db
		.collection<StoredHonorDay>(HONOR_DAYS)
		.find({})
		.sort({ _id: -1 })
		.limit(1)
		.toArray();
	return newest ?? null;
}

/**
 * Settles every day that is over and not settled yet, oldest first, since a
 * Warlord carries over from the day before. Answers the days this call wrote.
 * Safe to run twice.
 */
export async function settleHonors(
	db: Db,
	rules: HonorRules,
	now: Date
): Promise<StoredHonorDay[]> {
	if (!rules.enabled) {
		return [];
	}
	let newest = await newestHonorDay(db);
	const written: StoredHonorDay[] = [];
	const days = db.collection<StoredHonorDay>(HONOR_DAYS);
	const toSettle = honorDaysToSettle(newest?._id ?? null, now);
	if (toSettle.length === 0) {
		return [];
	}
	const { bans } = await staffBansInForce(db, now);
	const banned = new Set(bans.map((ban) => ban.steamId));
	const allowed = (merc: { steamId: string }) => !banned.has(merc.steamId);
	for (const day of toSettle) {
		const entries = (await readHonorEntries(db, day)).filter(allowed);
		const before = (newest?.holders ?? []).filter(allowed);
		const fields = {
			holders: awardHonors(day, entries, before, rules),
			mercs: new Set(entries.map((entry) => entry.steamId)).size,
			settledAt: now,
		};
		if (await insertOnce(days, day, fields)) {
			newest = { _id: day, ...fields };
			written.push(newest);
		} else {
			// Another process was first: its holders stand.
			newest = (await days.findOne({ _id: day })) ?? newest;
		}
	}
	return written;
}

let lastSettle = Number.NEGATIVE_INFINITY;
let settling: Promise<StoredHonorDay[]> | null = null;
const keep = () =>
	new TtlCache<{ day: StoredHonorDay | null }>(HOLDERS_TTL_MS, 1);
let holdersCache = keep();

/** Settlement, at most once a minute per process and one at a time. */
export function settleHonorsSometimes(
	db: Db,
	rules: HonorRules,
	now: Date
): Promise<StoredHonorDay[]> {
	const at = now.getTime();
	if (settling) {
		return settling.then(() => []);
	}
	if (at >= lastSettle && at - lastSettle < SETTLE_EVERY_MS) {
		return Promise.resolve([]);
	}
	lastSettle = at;
	settling = settleHonors(db, rules, now)
		.then((written) => {
			if (written.length > 0) {
				holdersCache = keep();
			}
			return written;
		})
		.finally(() => {
			settling = null;
		});
	return settling;
}

/** Forgets the kept holders and when settlement last ran. For tests. */
export function forgetHonors(): void {
	lastSettle = Number.NEGATIVE_INFINITY;
	settling = null;
	holdersCache = keep();
}

/**
 * The day whose holders wear their titles now: the last one, or the one
 * before it until the last one is settled. Older titles have run out.
 */
async function currentHonorDay(
	db: Db,
	now: Date
): Promise<StoredHonorDay | null> {
	const at = now.getTime();
	const kept = holdersCache.get("now", at);
	const day = kept ? kept.day : await newestHonorDay(db);
	if (!kept) {
		holdersCache.set("now", { day }, at);
	}
	return day && day._id >= lastHonorDay(at - DAY) ? day : null;
}

/** The answer of GET /api/renown/honors. */
export async function readHonors(
	db: Db,
	rules: HonorRules,
	now: Date
): Promise<HonorsAnswer> {
	const current = rules.enabled ? await currentHonorDay(db, now) : null;
	return {
		day: current?._id ?? null,
		// The next day is named once it is over and its reports are in.
		endsAt: current
			? new Date(
					honorDayRange(current._id).end.getTime() + DAY + HONOR_SETTLE_DELAY_MS
				).toISOString()
			: null,
		holders: current?.holders ?? [],
		warlordXpPercent: rules.warlordXpPercent,
		xpCapPercent: rules.xpCapPercent,
		xpPercent: rules.xpPercent,
	};
}

/** What a sync tells the game server about the merc's honours. */
export interface HonorSyncNews {
	/** Extra XP in percent, 0 for a merc with no honour. */
	percent: number;
	/** The title they wear in chat, "" for none. */
	title: string;
}

export async function honorSyncNews(
	db: Db,
	steamId: string,
	rules: HonorRules,
	now: Date
): Promise<HonorSyncNews> {
	const { holders } = await readHonors(db, rules, now);
	const held = honorsHeldBy(holders, steamId);
	return {
		percent: honorXpPercent(held, rules),
		title: held[0]?.title ?? "",
	};
}

/** One log line per settled day. */
export function honorDayLine(day: StoredHonorDay): string {
	const titles = day.holders
		.map((holder) => `${holder.honorId}=${holder.steamId}`)
		.join(" ");
	return `Renown honours for ${day._id}: ${day.mercs} mercs, ${titles || "no titles"}`;
}
