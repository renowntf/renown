import {
	canteenTally,
	type MatchSquadMerc,
	orderMatchSquad,
	runAfkOf,
	squadClassId,
} from "@renown/game-data";
import type { Db } from "mongodb";

import { PERSONAL_RUN_ID, readPersonalSquad } from "./run-together";
import type { FriendSummary } from "./steam-friends";

// The squad of a finished run, for the end screen's lineup. Every merc of a
// run has their own row in `renown_run_sessions`, written by their own sync
// with their class and what they did; the rows of one run on one game server
// are the squad. Where every merc has a run of their own, run-together.ts
// finds the squad.

const RUN_SESSIONS = "renown_run_sessions";
const STEAM_ID = /^[0-9]{17}$/;

/** More rows than any mode has mercs: late joiners and leavers count too. */
const SQUAD_ROWS = 32;

export interface SquadRow {
	afk?: unknown;
	canteens?: unknown;
	classId?: unknown;
	damage?: unknown;
	displayName?: unknown;
	healing?: unknown;
	robots?: unknown;
	runId?: unknown;
	scoreboard?: unknown;
	steamId?: unknown;
	/** When the merc's sync last wrote the row. */
	syncedAt?: unknown;
}

/** The rows of everyone who played this merc's run on its game server. */
export async function readSquadRows(
	db: Db,
	runId: string,
	serverId: unknown,
	steamId: string
): Promise<SquadRow[]> {
	if (typeof serverId !== "string" || !serverId) {
		return [];
	}
	if (PERSONAL_RUN_ID.test(runId)) {
		return await readPersonalSquad<SquadRow>(
			db,
			RUN_SESSIONS,
			{ runId, serverId, steamId },
			SQUAD_ROWS
		);
	}
	return await db
		.collection<SquadRow>(RUN_SESSIONS)
		.find({ runId, serverId })
		.limit(SQUAD_ROWS)
		.toArray();
}

/** The Steam IDs whose name and picture Steam can be asked for. */
export function squadSteamIds(rows: readonly SquadRow[]): string[] {
	return rows.flatMap((row) =>
		typeof row.steamId === "string" && STEAM_ID.test(row.steamId)
			? [row.steamId]
			: []
	);
}

function tally(value: unknown): number | null {
	return typeof value === "number" && Number.isFinite(value) && value >= 0
		? Math.trunc(value)
		: null;
}

/**
 * The squad as the end screen shows it: scoreboard order, at most ten, the
 * reader always in. Names and pictures are Steam's public ones; the reader's
 * are their own account's.
 */
export function matchSquad(
	rows: readonly SquadRow[],
	reader: { avatarUrl: string | null; displayName: string; steamId: string },
	summaries: ReadonlyMap<string, Pick<FriendSummary, "displayName" | "image">>
): MatchSquadMerc[] {
	const seen = new Set<string>();
	const squad: MatchSquadMerc[] = [];
	for (const row of rows) {
		const steamId = typeof row.steamId === "string" ? row.steamId : "";
		if (!steamId || seen.has(steamId)) {
			continue;
		}
		seen.add(steamId);
		const you = steamId === reader.steamId;
		const summary = summaries.get(steamId);
		const stored =
			typeof row.displayName === "string" ? row.displayName.trim() : "";
		const afk = runAfkOf(row.afk);
		const canteens = canteenTally(row.scoreboard, row.canteens);
		squad.push({
			...(afk ? { afk } : {}),
			avatarUrl: you
				? (reader.avatarUrl ?? summary?.image ?? null)
				: (summary?.image ?? null),
			...(canteens ? { canteens } : {}),
			classId: squadClassId(row.classId),
			damage: tally(row.damage),
			displayName:
				(you ? reader.displayName : summary?.displayName) ||
				summary?.displayName ||
				stored ||
				"Merc",
			healing: tally(row.healing),
			playerId: steamId,
			robots: tally(row.robots),
			you,
		});
	}
	return orderMatchSquad(squad);
}
