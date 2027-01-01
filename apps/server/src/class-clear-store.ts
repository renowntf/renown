import {
	CLASS_CLEAR_KIND,
	type ClassClear,
	type ClassClearKind,
	type ClassClearRun,
	classClearClassLabel,
	classClearMissionName,
	classClearsOfRun,
	classRosterClear,
	type MissionClassClears,
	missionClassClears,
	TF_CLASS_IDS,
	type TfClassId,
} from "@renown/game-data";
import { Effect } from "effect";
import type { Db } from "mongodb";

import {
	CONTRACT_PAYOUT_XP_CAP,
	type ContractPayout,
} from "./contract-payout-store";
import { announceOnce, insertOnce, type RewardTaker } from "./lib/mongo-once";
import { Database } from "./services/database";

// Class clears (rules in game-data class-clears.ts): a wave or mission pays
// once more for each class a merc clears it as, and a mission done as all
// nine classes pays a roster bonus.
//
// `renown_class_clears` holds one document per merc and clear, keyed as
// class-clears.ts keys it. A run report strikes them; any later sync of that
// merc hands the waiting ones to the game server that syncs, added up into
// one payout so a run's clears take one line of chat, not one each.

export const CLASS_CLEARS = "renown_class_clears";

export interface StoredClassClear {
	_id: string;
	announcedAt: Date | null;
	announcedBy: string | null;
	classId: TfClassId | null;
	kind: ClassClearKind;
	missionId: string;
	steamId: string;
	struckAt: Date;
	wave: number | null;
	xp: number;
}

/** The class clears of a sync answer's `contractXp`, added up. */
export interface ClassClearPayout extends ContractPayout {
	kind: typeof CLASS_CLEAR_KIND;
}

function storedFields(
	steamId: string,
	clear: ClassClear,
	now: Date
): Omit<StoredClassClear, "_id"> {
	return {
		announcedAt: null,
		announcedBy: null,
		classId: clear.classId,
		kind: clear.kind,
		missionId: clear.missionId,
		steamId,
		struckAt: now,
		wave: clear.wave,
		xp: Math.min(CONTRACT_PAYOUT_XP_CAP, clear.xp),
	};
}

/**
 * Keeps the class clears a run report earns its merc. Returns the clears
 * this report struck first (a repeat strikes nothing), the roster bonus
 * among them when this run made the ninth class. The bonus is looked at on
 * every report of a completed mission, so one whose write failed comes later.
 */
export async function strikeClassClears(
	db: Db,
	steamId: string,
	playlistId: string | null | undefined,
	run: ClassClearRun,
	now: Date
): Promise<ClassClear[]> {
	const collection = db.collection<StoredClassClear>(CLASS_CLEARS);
	const clears = classClearsOfRun(steamId, playlistId, run);
	const written = await Promise.all(
		clears.map((clear) =>
			insertOnce(collection, clear.key, storedFields(steamId, clear, now))
		)
	);
	const struck = clears.filter((_, index) => written[index]);
	const mission = clears.find((clear) => clear.kind === "mission");
	if (mission) {
		const classes = await collection.distinct("classId", {
			kind: "mission",
			missionId: mission.missionId,
			steamId,
		});
		if (TF_CLASS_IDS.every((classId) => classes.includes(classId))) {
			const roster = classRosterClear(steamId, mission.missionId);
			if (
				await insertOnce(
					collection,
					roster.key,
					storedFields(steamId, roster, now)
				)
			) {
				struck.push(roster);
			}
		}
	}
	return struck;
}

/**
 * "Medic on Doe's Drill: mission, 3 waves" for clears of one mission and
 * class, "Doe's Drill: mission, 8 waves as 2 classes" for several classes,
 * or a count when they span several missions.
 */
export function classClearTitle(
	clears: readonly Pick<StoredClassClear, "classId" | "kind" | "missionId">[]
): string {
	const missions = new Set(clears.map((clear) => clear.missionId));
	const classes = new Set(
		clears
			.filter((clear) => clear.classId !== null)
			.map((clear) => clear.classId)
	);
	const waves = clears.filter((clear) => clear.kind === "wave").length;
	const parts = [
		...(clears.some((clear) => clear.kind === "mission") ? ["mission"] : []),
		...(waves > 0 ? [`${waves} wave${waves === 1 ? "" : "s"}`] : []),
		...(clears.some((clear) => clear.kind === "roster")
			? ["all nine classes"]
			: []),
	];
	const [missionId] = missions;
	const [classId] = classes;
	if (missions.size === 1 && missionId !== undefined) {
		const who =
			classes.size === 1 && classId
				? `${classClearClassLabel(classId)} on `
				: "";
		const as = classes.size > 1 ? ` as ${classes.size} classes` : "";
		return `${who}${classClearMissionName(missionId)}: ${parts.join(", ")}${as}`;
	}
	return `${clears.length} class clears on ${missions.size} mission${missions.size === 1 ? "" : "s"}`;
}

/**
 * Hands the merc's class clears no game server has paid yet to this one, as
 * one payout of at most CONTRACT_PAYOUT_XP_CAP; what does not fit waits for
 * the next sync. Null when there is nothing waiting or no room.
 */
export async function announceClassClears(
	db: Db,
	merc: RewardTaker,
	room: number,
	now: Date
): Promise<ClassClearPayout | null> {
	if (room <= 0) {
		return null;
	}
	const collection = db.collection<StoredClassClear>(CLASS_CLEARS);
	const waiting = await collection
		.find({ announcedAt: null, steamId: merc.steamId })
		.sort({ struckAt: 1 })
		.limit(200)
		.toArray();
	// The oldest that fit under the cap; what a game server claimed first in
	// the meantime is left out of this payout.
	const picked: StoredClassClear[] = [];
	let budget = CONTRACT_PAYOUT_XP_CAP;
	for (const clear of waiting) {
		if (clear.xp > budget) {
			break;
		}
		picked.push(clear);
		budget -= clear.xp;
	}
	const claimed = await Promise.all(
		picked.map((clear) => announceOnce(collection, clear._id, now, merc))
	);
	const paid = picked.filter((_, index) => claimed[index]);
	const [first] = paid;
	if (!first) {
		return null;
	}
	const xp = paid.reduce((sum, clear) => sum + clear.xp, 0);
	return {
		id: `class:${first._id}`,
		kind: CLASS_CLEAR_KIND,
		title: classClearTitle(paid),
		xp,
	};
}

/** A merc's class clears, by mission, for the site. */
export interface ClassClearStanding {
	missions: MissionClassClears[];
	steamId: string | null;
	/** Every class clear XP the merc has earned. */
	xp: number;
}

export function emptyClassClears(steamId: string | null): ClassClearStanding {
	return { missions: [], steamId, xp: 0 };
}

export async function readClassClears(
	db: Db,
	steamId: string
): Promise<ClassClearStanding> {
	const clears = await db
		.collection<StoredClassClear>(CLASS_CLEARS)
		.find(
			{ steamId },
			{ projection: { classId: 1, kind: 1, missionId: 1, wave: 1, xp: 1 } }
		)
		.toArray();
	return {
		missions: [...missionClassClears(clears).values()].sort((a, b) =>
			a.missionId.localeCompare(b.missionId)
		),
		steamId,
		xp: clears.reduce((sum, clear) => sum + clear.xp, 0),
	};
}

/** Indexes for waiting payouts and the roster check, created at start. */
export const ensureClassClearIndexes = Effect.gen(function* () {
	const database = yield* Database;
	yield* database
		.run(async (db) => {
			const collection = db.collection(CLASS_CLEARS);
			await collection.createIndex({ steamId: 1, announcedAt: 1, struckAt: 1 });
			await collection.createIndex({ steamId: 1, missionId: 1, kind: 1 });
		})
		.pipe(
			Effect.tapError(() =>
				Effect.logWarning("Renown could not create the class clear indexes")
			),
			Effect.orElseSucceed(() => undefined)
		);
});
