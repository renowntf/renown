import {
	type ChatBadges,
	type ChatRole,
	cosmeticItem,
	getCasualProgression,
	type TfClassId,
	type TunableValues,
} from "@renown/game-data";
import type { Db } from "mongodb";

import type { AchievementContractRules } from "../achievement-store";
import { readCollectorStanding } from "../collector-store";
import { readLooks } from "../cosmetics-store";
import { nonNegativeNumber } from "../domain";
import { readPlayerClasses } from "../player-class";
import { latestServerProgress } from "../progress-reads";
import { findLiveMatchOf } from "../routes/live";
import { readServerAccess } from "../server-access-store";

// What a merc shows next to their name in chat (game-data ChatBadges),
// worked out from their own records when they post and stored with the
// line. A record that cannot be read leaves its badge out: a badge never
// costs a merc their line. Kept for a minute per merc, so a chatty merc is
// not read again for every line.

const KEEP_MS = 60_000;
/** Above this many remembered mercs the oldest are dropped. */
const MEMORY = 2000;

type Records = Omit<ChatBadges, "role">;

const kept = new Map<string, { at: number; records: Records }>();

/** What the Collector level needs: Admin's contract rules and tunables. */
export interface BadgeRules {
	rules: AchievementContractRules;
	values: TunableValues;
}

async function soft<T>(read: Promise<T>): Promise<T | null> {
	try {
		return await read;
	} catch {
		return null;
	}
}

/**
 * The server a merc plays on now, for the "in game" badge. A private server
 * is left out, as it is from every list of the site, and so is one whose
 * access could not be read.
 */
async function readInGame(
	db: Db,
	steamId: string,
	now: number
): Promise<Records["inGame"]> {
	const match = await findLiveMatchOf(db, steamId, now);
	if (!match || (await readServerAccess(db, match._id)).private) {
		return null;
	}
	return { label: match.label, serverId: match._id };
}

async function readRecords(
	db: Db,
	steamId: string,
	context: BadgeRules,
	now: number
): Promise<Records> {
	const [classes, collector, inGame, progress, looks] = await Promise.all([
		soft(readPlayerClasses(db, [steamId])),
		soft(readCollectorStanding(db, steamId, context.rules, context.values)),
		soft(readInGame(db, steamId, now)),
		soft(latestServerProgress(db, steamId)),
		soft(readLooks(db, [steamId])),
	]);
	const title = cosmeticItem(looks?.[steamId]?.title);
	return {
		classId: classes?.get(steamId) ?? null,
		collectorLevel: collector && collector.level >= 1 ? collector.level : null,
		inGame,
		level: progress
			? getCasualProgression(nonNegativeNumber(progress.xp?.career)).level
			: null,
		title: title?.kind === "title" ? title.name : null,
	};
}

/**
 * A merc's badges now. `classId` is set for a line written in game: the
 * class they are on there wins over the last one the site knows.
 */
export async function readChatBadges(
	db: Db,
	merc: { classId?: TfClassId | null; role: ChatRole | null; steamId: string },
	context: BadgeRules,
	now: number
): Promise<ChatBadges> {
	const fresh = kept.get(merc.steamId);
	let records = fresh && now - fresh.at < KEEP_MS ? fresh.records : null;
	if (!records) {
		records = await readRecords(db, merc.steamId, context, now);
		if (kept.size >= MEMORY) {
			for (const key of [...kept.keys()].slice(0, MEMORY / 2)) {
				kept.delete(key);
			}
		}
		kept.set(merc.steamId, { at: now, records });
	}
	return {
		...records,
		classId: merc.classId ?? records.classId,
		role: merc.role,
	};
}

/** Forgets every remembered badge (tests). */
export function forgetChatBadges(): void {
	kept.clear();
}
