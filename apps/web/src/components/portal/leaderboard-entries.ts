// The leaderboards the portal shows: which scopes it asks the API for, and a
// defensive reader for each answer. No markup.

import { env } from "@renown/env/web";
import type {
	GameModeId,
	LeaderboardEntry,
	LeaderboardSnapshot,
	PlayerRegionId,
} from "@renown/game-data";

export const LEADERBOARD_SCOPES = [
	"career",
	"mission",
	"season",
	"wave",
] as const satisfies readonly (keyof LeaderboardSnapshot)[];

type LeaderboardScope = (typeof LEADERBOARD_SCOPES)[number];

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isGameModeId(value: unknown): value is GameModeId {
	return value === "rift" || value === "expedition" || value === "aot";
}

const LEADERBOARD_CLASSES = new Set([
	"demoman",
	"engineer",
	"heavy",
	"medic",
	"pyro",
	"scout",
	"sniper",
	"soldier",
	"spy",
]);

export function parseLeaderboardEntries(
	value: unknown
): readonly LeaderboardEntry[] {
	if (!(isRecord(value) && Array.isArray(value.entries))) {
		return [];
	}
	return value.entries.flatMap((entry) => {
		if (
			!isRecord(entry) ||
			typeof entry.displayName !== "string" ||
			!entry.displayName.trim() ||
			typeof entry.rank !== "number" ||
			!Number.isInteger(entry.rank) ||
			entry.rank < 1 ||
			typeof entry.unit !== "string" ||
			!entry.unit.trim() ||
			typeof entry.value !== "number" ||
			!Number.isFinite(entry.value)
		) {
			return [];
		}
		const parsed: LeaderboardEntry = {
			displayName: entry.displayName,
			rank: entry.rank,
			unit: entry.unit,
			value: Math.max(0, entry.value),
		};
		if (typeof entry.mapId === "string") {
			parsed.mapId = entry.mapId;
		}
		if (isGameModeId(entry.mode)) {
			parsed.mode = entry.mode;
		}
		// The podium stands the top three as their own mercs: their Steam id
		// finds their loadout, the class picks the model.
		if (typeof entry.steamId === "string" && /^\d{1,20}$/.test(entry.steamId)) {
			parsed.steamId = entry.steamId;
		}
		if (
			typeof entry.classId === "string" &&
			LEADERBOARD_CLASSES.has(entry.classId)
		) {
			parsed.classId = entry.classId as LeaderboardEntry["classId"];
		}
		return [parsed];
	});
}

/** One scope's board, of one region's mercs when a region is given; null
 *  when the API does not answer with one. */
async function fetchBoard(
	scope: LeaderboardScope,
	signal: AbortSignal,
	region?: PlayerRegionId
): Promise<readonly LeaderboardEntry[] | null> {
	const response = await fetch(
		new URL(
			`/api/renown/leaderboards?scope=${scope}${region ? `&region=${region}` : ""}`,
			env.NEXT_PUBLIC_SERVER_URL
		),
		{ signal }
	);
	return response.ok
		? parseLeaderboardEntries(await response.json().catch(() => null))
		: null;
}

/** One region's boards; a scope that fails is left out, not empty. */
export async function fetchRegionLeaderboards(
	region: PlayerRegionId,
	signal: AbortSignal
): Promise<Partial<LeaderboardSnapshot>> {
	const boards = await Promise.all(
		LEADERBOARD_SCOPES.map(
			async (scope) => [scope, await fetchBoard(scope, signal, region)] as const
		)
	);
	return Object.fromEntries(boards.filter(([, entries]) => entries !== null));
}

/** Every scope's board from the API, or from the browser's cache while the
 *  API says it is good; a scope that fails reads as empty. */
export function fetchLeaderboards(
	signal: AbortSignal
): Promise<
	{ entries: readonly LeaderboardEntry[]; scope: LeaderboardScope }[]
> {
	return Promise.all(
		LEADERBOARD_SCOPES.map(async (scope) => ({
			entries: (await fetchBoard(scope, signal)) ?? [],
			scope,
		}))
	);
}
