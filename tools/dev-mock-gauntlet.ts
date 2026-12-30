// Gauntlet in the mock API (see dev-mock-api.ts). EXAMPLE DATA ONLY: the
// runs, mercs and depths below are made up. The board is folded from example
// run rows with game-data's foldGauntletRuns, the way the API folds the real
// ones.
//
//   GET /api/renown/gauntlet/board          today's and all time's deepest runs
//   GET /api/renown/stats/player/:steamId   a stat sheet with a Gauntlet best,
//                                           for the profile's Gauntlet line
//   MOCK_GAUNTLET=empty                     no runs yet
//   MOCK_GAUNTLET=closed                    answer 404, as an API from before Gauntlet

import {
	DEFAULT_STATS,
	foldGauntletRuns,
	type GauntletRunRow,
	getPlaylistState,
} from "../packages/game-data/src/index";
import { type MockAnswer, ok, refuse } from "./dev-mock/answer";
import { HOUR } from "./dev-mock/time";
import { EXAMPLE_MERC, personal } from "./dev-mock-examples";

const mode = process.env.MOCK_GAUNTLET ?? "open";

const MERCS = [
	[EXAMPLE_MERC.steamId, EXAMPLE_MERC.displayName, "soldier"],
	["76561198000001002", "Example Medic", "medic"],
	["76561198000001003", "Example Heavy", "heavy"],
	["76561198000001004", "Example Engineer", "engineer"],
	["76561198000001005", "Example Scout", "scout"],
	["76561198000001006", "Example Sniper", "sniper"],
	["76561198000001007", "Example Pyro", "pyro"],
	["76561198000001008", "Example Spy", "spy"],
] as const;

/** Example runs: [run id, hours ago, depth, map index, mercs (index, fell out earlier by)]. */
const RUNS: readonly [string, number, number, number, readonly (readonly [number, number])[]][] = [
	["r1", 2, 17, 0, [[0, 0], [1, 0], [2, 3], [3, 0]]],
	["r2", 5, 11, 1, [[4, 0], [5, 0]]],
	["r3", 1, 8, 2, [[6, 0], [7, 2], [1, 0]]],
	["r4", 30, 26, 0, [[2, 0], [3, 0], [4, 0], [5, 4], [6, 0], [0, 0]]],
	["r5", 54, 21, 1, [[7, 0], [1, 0]]],
	["r6", 80, 14, 2, [[0, 0]]],
];

function rows(now: number): GauntletRunRow[] {
	const maps = getPlaylistState("gauntlet", new Date(now)).current.entries.map((entry) => entry.mapId);
	return RUNS.flatMap(([runId, hoursAgo, depth, mapIndex, squad]) =>
		squad.map(([merc, fellEarlier]) => {
			const [steamId, displayName, classId] = MERCS[merc] ?? MERCS[0];
			return {
				classId,
				depth: depth - fellEarlier,
				displayName,
				durationSeconds: depth * 95,
				map: maps[mapIndex % Math.max(1, maps.length)] ?? "mvm_decoy",
				runId,
				serverId: "example-gauntlet",
				steamId,
				syncedAt: new Date(now - hoursAgo * HOUR),
			};
		})
	);
}

function board(now: number) {
	const day = getPlaylistState("gauntlet", new Date(now)).current;
	const all = mode === "empty" ? [] : rows(now);
	const startsAt = Date.parse(day.startsAt);
	return {
		allTime: foldGauntletRuns(all),
		dayKey: day.key,
		today: foldGauntletRuns(all.filter((row) => new Date(row.syncedAt).getTime() >= startsAt)),
	};
}

/** The deepest example run of a merc, 0 for one with none. */
function bestDepth(steamId: string, now: number): number {
	return Math.max(0, ...rows(now).filter((row) => row.steamId === steamId).map((row) => row.depth ?? 0));
}

export function handleMockGauntlet(request: Request): MockAnswer | null {
	const { pathname } = new URL(request.url);
	if (request.method !== "GET") {
		return null;
	}
	const now = Date.now();
	if (pathname === "/api/renown/gauntlet/board") {
		return mode === "closed" ? refuse("Not found", 404) : ok(board(now));
	}
	const player = pathname.match(/^\/api\/renown\/stats\/player\/([0-9]{17})$/);
	if (player?.[1] && mode !== "closed") {
		const depth = mode === "empty" ? 0 : bestDepth(player[1], now);
		const stats = player[1] === EXAMPLE_MERC.steamId ? personal().defaultStats : DEFAULT_STATS;
		const career = { ...stats, gauntletBestDepth: depth, gauntletRuns: depth > 0 ? 4 : 0, perksPicked: depth * 3 };
		return ok({
			career,
			displayName: MERCS.find(([id]) => id === player[1])?.[1] ?? "Example Merc",
			season: career,
			seasonNumber: 0,
			steamId: player[1],
			updatedAt: new Date(now).toISOString(),
		});
	}
	return null;
}
