import {
	findMapById,
	GAUNTLET_PICK_SECONDS,
	type GauntletBuild,
	type GauntletPickChoice,
	type GauntletPickRoundAnswer,
	type GauntletPickRoundRequest,
	gauntletPickBuild,
	gauntletPickMission,
	gauntletPickOffer,
	gauntletPerkById,
	type RunPick,
	type RunPickOffer,
} from "@renown/game-data";
import { Effect } from "effect";
import type { Db } from "mongodb";

import { Database } from "./services/database";

// Gauntlet perk picks (game-data gauntlet-picks.ts): one row per merc and
// pick in `renown_run_picks`, keyed by its pick id, with the round it
// belongs to. A row holds perk ids and levels only; the page's names, lines
// and icons come from the perk catalog when it is read. Rows go a day after
// they open (TTL index). The routes are in routes/run-picks.ts.

export const RUN_PICKS = "renown_run_picks";
const ROW_LIFETIME_SECONDS = 86_400;

export interface StoredRunPick {
	_id: string;
	roundId: string;
	serverId: string;
	runId: string;
	steamId: string;
	name: string;
	classId: string;
	map: string;
	wave: number;
	round: number;
	offers: string[];
	build: Record<string, number>;
	chosen: string | null;
	chosenAt: Date | null;
	createdAt: Date;
	expiresAt: Date;
}

/** What taking a pick on the page came to. */
export type TakePickResult =
	| { kind: "taken"; pick: RunPick }
	| { kind: "closed" }
	| { kind: "not-theirs" }
	| { kind: "not-offered" };

function picks(db: Db) {
	return db.collection<StoredRunPick>(RUN_PICKS);
}

/** A random id of 32 hex digits. */
function newId(): string {
	return crypto.randomUUID().replaceAll("-", "");
}

function roundAnswer(
	rows: readonly StoredRunPick[]
): GauntletPickRoundAnswer | null {
	const [first] = rows;
	if (!first) {
		return null;
	}
	const choices: GauntletPickChoice[] = rows.map((row) => ({
		chosen: row.chosen,
		pickId: row._id,
		steamId: row.steamId,
	}));
	return {
		done: choices.every((choice) => choice.chosen !== null),
		expiresAt: first.expiresAt.toISOString(),
		pickRoundId: first.roundId,
		picks: choices,
	};
}

/** Opens a round: one pick row per merc, all with the same deadline. */
export async function openPickRound(
	db: Db,
	request: GauntletPickRoundRequest,
	now: number
): Promise<GauntletPickRoundAnswer> {
	const roundId = newId();
	const createdAt = new Date(now);
	const expiresAt = new Date(
		now + (request.seconds ?? GAUNTLET_PICK_SECONDS) * 1000
	);
	const rows: StoredRunPick[] = request.mercs.map((merc) => ({
		_id: newId(),
		build: { ...merc.build },
		chosen: null,
		chosenAt: null,
		classId: merc.classId,
		createdAt,
		expiresAt,
		map: request.map,
		name: merc.name,
		offers: [...merc.offers],
		round: request.round,
		roundId,
		runId: request.runId,
		serverId: request.serverId,
		steamId: merc.steamId,
		wave: request.wave,
	}));
	await picks(db).insertMany(rows);
	return roundAnswer(rows) as GauntletPickRoundAnswer;
}

export async function readPickRound(
	db: Db,
	roundId: string
): Promise<GauntletPickRoundAnswer | null> {
	return roundAnswer(await picks(db).find({ roundId }).toArray());
}

/**
 * Records picks the mercs took in game (the fallback menu, or the first
 * offer on the timeout). A pick already taken, or an offer the merc did not
 * have, is left as it is.
 */
export async function recordRoundChoices(
	db: Db,
	roundId: string,
	choices: readonly { steamId: string; offerId: string }[],
	now: number
): Promise<GauntletPickRoundAnswer | null> {
	for (const choice of choices) {
		await picks(db).updateOne(
			{
				chosen: null,
				offers: choice.offerId,
				roundId,
				steamId: choice.steamId,
			},
			{ $set: { chosen: choice.offerId, chosenAt: new Date(now) } }
		);
	}
	return readPickRound(db, roundId);
}

function offersOf(row: StoredRunPick): RunPickOffer[] {
	return row.offers.flatMap((id) => {
		const offer = gauntletPickOffer(id, row.build[id] ?? 0);
		return offer ? [offer] : [];
	});
}

/** The page's view of one merc's pick, with the squad of its round. */
function runPickOf(
	row: StoredRunPick,
	squad: readonly StoredRunPick[],
	now: number
): RunPick {
	return {
		build: gauntletPickBuild(row.build as GauntletBuild),
		chosen: row.chosen,
		expiresAt: row.expiresAt.toISOString(),
		mission: gauntletPickMission(findMapById(row.map)?.label ?? row.map),
		offers: offersOf(row),
		pickId: row._id,
		round: row.round,
		serverTime: new Date(now).toISOString(),
		squad: squad.map((merc) => {
			const perk = merc.chosen ? gauntletPerkById(merc.chosen) : undefined;
			return {
				classId: merc.classId,
				name: merc.name,
				picked: perk
					? { icon: perk.icon, name: perk.name, quality: perk.quality }
					: null,
				self: merc.steamId === row.steamId,
				steamId: merc.steamId,
			};
		}),
		wave: row.wave,
	};
}

async function withSquad(
	db: Db,
	row: StoredRunPick,
	now: number
): Promise<RunPick> {
	return runPickOf(
		row,
		await picks(db).find({ roundId: row.roundId }).toArray(),
		now
	);
}

/** The merc's newest pick that is still open, taken or not. */
export async function readOpenPick(
	db: Db,
	steamId: string,
	now: number
): Promise<RunPick | null> {
	const row = await picks(db).findOne(
		{ expiresAt: { $gt: new Date(now) }, steamId },
		{ sort: { createdAt: -1 } }
	);
	return row ? withSquad(db, row, now) : null;
}

/** Takes one offer of the merc's pick, once, before its deadline. */
export async function takePick(
	db: Db,
	steamId: string,
	pickId: string,
	offerId: string,
	now: number
): Promise<TakePickResult> {
	const row = await picks(db).findOne({ _id: pickId });
	if (!row) {
		return { kind: "closed" };
	}
	if (row.steamId !== steamId) {
		return { kind: "not-theirs" };
	}
	if (row.chosen !== null || row.expiresAt.getTime() <= now) {
		return { kind: "closed" };
	}
	if (!row.offers.includes(offerId)) {
		return { kind: "not-offered" };
	}
	const taken = await picks(db).updateOne(
		{ _id: pickId, chosen: null, expiresAt: { $gt: new Date(now) } },
		{ $set: { chosen: offerId, chosenAt: new Date(now) } }
	);
	if (taken.matchedCount === 0) {
		return { kind: "closed" };
	}
	return {
		kind: "taken",
		pick: await withSquad(db, { ...row, chosen: offerId }, now),
	};
}

export const ensureRunPickIndexes = Effect.gen(function* () {
	const database = yield* Database;
	yield* database
		.run(async (db) => {
			await picks(db).createIndex({ roundId: 1 });
			await picks(db).createIndex({ steamId: 1, createdAt: -1 });
			return picks(db).createIndex(
				{ createdAt: 1 },
				{ expireAfterSeconds: ROW_LIFETIME_SECONDS }
			);
		})
		.pipe(
			Effect.tapError(() =>
				Effect.logWarning("Renown could not create the pick indexes")
			),
			Effect.orElseSucceed(() => "")
		);
});
