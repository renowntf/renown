import {
	type CollectorInputs,
	type CollectorStanding,
	type CollectorStrike,
	collectorBreakdown,
	collectorLevelWith,
	collectorMilestonesAt,
	collectorPointsWith,
	collectorStanding,
	collectorStrike,
	DEFAULT_TUNABLES,
	EMPTY_COLLECTOR_BREAKDOWN,
	getCasualProgression,
	HALLOWEEN_BOSS_CLASS,
	type LoggedCollectorRobot,
	SPELL_SHOP_ITEMS,
	type TunableValues,
} from "@renown/game-data";
import { Effect } from "effect";
import type { Db } from "mongodb";

import type { AchievementContractRules } from "./achievement-store";
import type { StoredSpellLoadout } from "./domain";
import {
	inventoryFromProgress,
	nonNegativeNumber,
	type StoredServerProgress,
} from "./domain";
import { announceOnce, insertOnce, type RewardTaker } from "./lib/mongo-once";
import { isRecord } from "./lib/stored-values";
import { latestServerProgress } from "./progress-reads";
import { ROBOT_LOG } from "./robot-log-store";
import {
	completedContracts,
	readPaidSeasonContracts,
	seasonMedals,
} from "./season-medals";
import { Database } from "./services/database";
import { readSmissmasStamps, SMISSMAS_IDS } from "./smissmas-store";

// The Collector level: what a merc's Collector's Book is worth, as a level
// from 1 to 50, with a title at the milestone levels. The rules and the
// points are in `@renown/game-data` (collector-level.ts,
// collector-progress.ts) and match the site's Book.
//
// The Book is read from what game servers already report: progress rows
// (season XP, spell tokens, upgrade tokens, completed contracts), completed
// runs, the robot log, and the spell loadout (imprints bought). A merc with
// rows from several game servers gets everything each of them reports. The
// Smissmas stamps come from their ledger (smissmas-store.ts) and the season
// medals from what their contracts paid (season-medals.ts), which keep them
// after the holiday and the season.
//
// `renown_collector_milestones` holds one document per merc and milestone
// level, keyed steamId:level. It is written once and never removed, so a
// milestone title stays even when the points drop (spent tokens leave the
// Book). `announcedAt` is set in the same write that hands the milestone to
// a game server, so each title is announced once.

export const COLLECTOR_MILESTONES_COLLECTION = "renown_collector_milestones";

const PROGRESS_LIMIT = 64;
const ROBOT_LIMIT = 5000;
const MILESTONE_LIMIT = 50;

export interface StoredCollectorMilestone {
	_id: string;
	announcedAt: Date | null;
	announcedBy: string | null;
	level: number;
	/** The points the merc had when it was reached. */
	points: number;
	reachedAt: Date;
	steamId: string;
}

const IMPRINT_IDS: ReadonlySet<string> = new Set(
	SPELL_SHOP_ITEMS.map((item) => item.id)
);

/** The season level a progress row reports, from its season XP. */
function seasonLevelOf(row: StoredServerProgress): number {
	const xp = isRecord(row.xp) ? row.xp : undefined;
	const season = nonNegativeNumber(xp?.season);
	return Math.min(100, getCasualProgression(season).level);
}

/** Everything a merc's Book holds, from what is stored. */
export async function readCollectorInputs(
	db: Db,
	steamId: string,
	rules: AchievementContractRules
): Promise<CollectorInputs> {
	const [rows, clearedRuns, robotDocs, loadout, progress, kept, paid] =
		await Promise.all([
			db
				.collection<StoredServerProgress>("renown_server_progress")
				.find({ steamId })
				.limit(PROGRESS_LIMIT)
				.toArray(),
			db
				.collection("renown_run_sessions")
				.distinct("missionId", { completed: true, steamId }),
			db.collection(ROBOT_LOG).find({ steamId }).limit(ROBOT_LIMIT).toArray(),
			db
				.collection<StoredSpellLoadout>("renown_spell_loadouts")
				.findOne({ _id: steamId }),
			latestServerProgress(db, steamId),
			readSmissmasStamps(db, steamId),
			readPaidSeasonContracts(db, steamId),
		]);

	const cleared = new Set<string>();
	for (const missionId of clearedRuns) {
		if (typeof missionId === "string") {
			cleared.add(missionId);
		}
	}
	const spells = new Set<string>();
	const tokens = new Set<string>();
	const completed = new Set<string>();
	// This season's XP from every server, or an older season's row above it.
	let seasonLevel = progress ? seasonLevelOf(progress) : 0;
	for (const row of rows) {
		const inventory = inventoryFromProgress(row);
		for (const spell of inventory.spellTokens) {
			spells.add(spell);
		}
		for (const [key, count] of Object.entries(inventory.tokens)) {
			if (count > 0) {
				tokens.add(key);
			}
		}
		for (const id of completedContracts(row)) {
			completed.add(id);
		}
		seasonLevel = Math.max(seasonLevel, seasonLevelOf(row));
	}
	// A sync writes its stamps after the Collector level is read, so a contract
	// it reports complete counts at once, as a season medal does.
	const stamps = new Set(kept);
	for (const id of completed) {
		const mission = rules.missionOf.get(id);
		if (mission !== undefined) {
			cleared.add(mission);
		}
		if (SMISSMAS_IDS.has(id)) {
			stamps.add(id);
		}
	}
	const imprints = new Set(
		(loadout?.ownedSpellItems ?? []).filter((id) => IMPRINT_IDS.has(id))
	);
	const logged: LoggedCollectorRobot[] = [];
	const bosses: { defeated: number; id: string }[] = [];
	for (const doc of robotDocs) {
		if (typeof doc.robotId !== "string") {
			continue;
		}
		if (doc.class === HALLOWEEN_BOSS_CLASS) {
			bosses.push({
				defeated: nonNegativeNumber(doc.destroyed),
				id: doc.robotId,
			});
		} else {
			logged.push({
				destroyed: nonNegativeNumber(doc.destroyed),
				giant: doc.giant === true,
				id: doc.robotId,
				seen: nonNegativeNumber(doc.seen),
			});
		}
	}

	return {
		bosses,
		clearedMissionIds: cleared,
		imprints: imprints.size,
		logged,
		medals: stamps.size + seasonMedals(paid, rows, rules.seasonIds).length,
		seasonLevel,
		spells: spells.size,
		tokens,
	};
}

async function readMilestones(db: Db, steamId: string) {
	return db
		.collection<StoredCollectorMilestone>(COLLECTOR_MILESTONES_COLLECTION)
		.find({ steamId })
		.limit(MILESTONE_LIMIT)
		.toArray();
}

/** The standing of a merc with no linked Steam ID. */
export function emptyCollectorStanding(
	steamId: string | null
): CollectorStanding {
	return collectorStanding(steamId, EMPTY_COLLECTOR_BREAKDOWN, []);
}

/** A merc's Collector level. Reads only. */
export async function readCollectorStanding(
	db: Db,
	steamId: string,
	rules: AchievementContractRules,
	/** Admin's tunables: points per thing and the level curve. */
	values: TunableValues = DEFAULT_TUNABLES
): Promise<CollectorStanding> {
	const [inputs, milestones] = await Promise.all([
		readCollectorInputs(db, steamId, rules),
		readMilestones(db, steamId),
	]);
	return collectorStanding(
		steamId,
		collectorBreakdown(inputs, collectorPointsWith(values)),
		milestones.map((entry) => entry.level),
		(points) => collectorLevelWith(points, values)
	);
}

/**
 * Keeps the milestones a merc's Book has reached and hands out the ones no
 * game server has announced, lowest first. The game server that gets a
 * milestone here announces its title; no later call gets it.
 */
export async function strikeCollectorMilestones(
	db: Db,
	merc: RewardTaker,
	rules: AchievementContractRules,
	now: Date,
	values: TunableValues = DEFAULT_TUNABLES
): Promise<CollectorStrike[]> {
	const { steamId } = merc;
	const [inputs, kept] = await Promise.all([
		readCollectorInputs(db, steamId, rules),
		readMilestones(db, steamId),
	]);
	const breakdown = collectorBreakdown(inputs, collectorPointsWith(values));
	const standing = collectorStanding(steamId, breakdown, [], (points) =>
		collectorLevelWith(points, values)
	);
	const collection = db.collection<StoredCollectorMilestone>(
		COLLECTOR_MILESTONES_COLLECTION
	);
	const docId = (level: number) => `${steamId}:${level}`;
	const known = new Set(kept.map((entry) => entry.level));
	const fresh = collectorMilestonesAt(standing.level)
		.map((entry) => entry.level)
		.filter((level) => !known.has(level));
	await Promise.all(
		fresh.map((level) =>
			insertOnce(collection, docId(level), {
				announcedAt: null,
				announcedBy: null,
				level,
				points: standing.points,
				reachedAt: now,
				steamId,
			})
		)
	);
	const waiting = [
		...kept
			.filter((entry) => !(entry.announcedAt instanceof Date))
			.map((entry) => entry.level),
		...fresh,
	].sort((a, b) => a - b);
	const strikes: CollectorStrike[] = [];
	for (const level of waiting) {
		const news = collectorStrike(level);
		if (!news) {
			continue;
		}
		if (await announceOnce(collection, docId(level), now, merc)) {
			strikes.push(news);
		}
	}
	return strikes;
}

/** Index for the Collector reads, created in the background at start. */
export const ensureCollectorIndexes = Effect.gen(function* () {
	const database = yield* Database;
	yield* database
		.run((db) =>
			db.collection(COLLECTOR_MILESTONES_COLLECTION).createIndex({ steamId: 1 })
		)
		.pipe(
			Effect.tapError(() =>
				Effect.logWarning("Renown could not create the Collector index")
			),
			Effect.orElseSucceed(() => "")
		);
});
