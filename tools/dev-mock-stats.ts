// Run stats in the mock API (see dev-mock-api.ts and game-data run-stats.ts).
// EXAMPLE DATA ONLY: every number is made up from the map and mission ids,
// so a map shows the same report on every load. Nothing of it may reach the
// app.
//
//   GET /api/renown/stats/maps
//   GET /api/renown/stats/maps/:map
//   GET /api/renown/stats/competitive?scope=map|mission|player&id=...
//
//   MOCK_STATS=open    (default) every map has runs
//   MOCK_STATS=empty   no runs anywhere yet
//   MOCK_STATS=closed  answer 404, as an API from before run stats does

import type {
	CompetitiveLine,
	CompetitiveStats,
	MapTotals,
	MapTotalsBoard,
	MapTotalsSheet,
	MissionTotals,
	RunTotals,
} from "../packages/game-data/src/index";
import {
	AOT_ROUTES,
	COMPETITIVE_SCOPES,
	emptyRunTotals,
	MVM_MISSIONS,
	WORKSHOP_MISSIONS,
	winRatio,
} from "../packages/game-data/src/index";
import { type MockAnswer, ok, refuse } from "./dev-mock/answer";
import { fnv1a } from "./dev-mock/random";
import { DAY } from "./dev-mock/time";

const mode = process.env.MOCK_STATS ?? "open";

interface MockMission {
	id: string;
	mapId: string;
	waves: number;
}

const MISSIONS: MockMission[] = [
	...MVM_MISSIONS,
	...WORKSHOP_MISSIONS,
	...AOT_ROUTES,
].map((mission) => ({
	id: mission.popfile.toLowerCase().replaceAll(/[^a-z0-9_-]/g, "-"),
	mapId: mission.mapId,
	waves: mission.waves,
}));

interface MockRun {
	attempts: number;
	averageClearSeconds: number | null;
	bestClearSeconds: number | null;
	clears: number;
	totals: RunTotals;
}

function missionRun(mission: MockMission, who = ""): MockRun {
	if (mode === "empty") {
		return {
			attempts: 0,
			averageClearSeconds: null,
			bestClearSeconds: null,
			clears: 0,
			totals: emptyRunTotals(),
		};
	}
	// The same id always gives the same report.
	const roll = fnv1a(`${who}${mission.id}`) / 4_294_967_296;
	const attempts = Math.round(roll * (who ? 9 : 160)) + (who ? 0 : 4);
	const clears = Math.round(attempts * (0.35 + roll * 0.5));
	const best = Math.round(mission.waves * (150 + roll * 60));
	const lost = attempts - clears;
	return {
		attempts,
		averageClearSeconds: clears > 0 ? Math.round(best * 1.28) : null,
		bestClearSeconds: clears > 0 ? best : null,
		clears,
		totals: {
			...emptyRunTotals(),
			clears,
			lastPlayedAt:
				attempts > 0
					? new Date(Date.now() - Math.round(roll * DAY)).toISOString()
					: null,
			// About 4 minutes a wave, times the mercs in each run.
			mercSeconds: Math.round(attempts * mission.waves * 240 * (4 + roll * 2)),
			robotsDestroyed: attempts * mission.waves * (38 + Math.round(roll * 20)),
			runs: attempts,
			uniqueMercs: Math.round(attempts * 2.6),
			wavesCleared:
				clears * mission.waves + Math.round(lost * mission.waves * 0.45),
		},
	};
}

function line(key: string, map: string | null, runs: MockRun[]): CompetitiveLine {
	const attempts = runs.reduce((sum, run) => sum + run.attempts, 0);
	const clears = runs.reduce((sum, run) => sum + run.clears, 0);
	const timed = runs.filter((run) => run.averageClearSeconds !== null);
	const average =
		clears > 0
			? Math.round(
					timed.reduce(
						(sum, run) => sum + (run.averageClearSeconds ?? 0) * run.clears,
						0
					) / clears
				)
			: null;
	const bests = timed.flatMap((run) =>
		run.bestClearSeconds === null ? [] : [run.bestClearSeconds]
	);
	return {
		attempts,
		averageClearSeconds: average,
		bestClearSeconds: bests.length > 0 ? Math.min(...bests) : null,
		clears,
		key,
		map,
		winRatio: winRatio(clears, attempts),
	};
}

function sum(totals: RunTotals[]): RunTotals {
	const out = emptyRunTotals();
	for (const entry of totals) {
		out.clears += entry.clears;
		out.mercSeconds += entry.mercSeconds;
		out.robotsDestroyed += entry.robotsDestroyed;
		out.runs += entry.runs;
		out.uniqueMercs += entry.uniqueMercs;
		out.wavesCleared += entry.wavesCleared;
		if (entry.lastPlayedAt && (!out.lastPlayedAt || entry.lastPlayedAt > out.lastPlayedAt)) {
			out.lastPlayedAt = entry.lastPlayedAt;
		}
	}
	// A merc who played two missions is one merc.
	out.uniqueMercs = Math.round(out.uniqueMercs * 0.7);
	return out;
}

function competitive(scope: CompetitiveStats["scope"], id: string | null): CompetitiveStats {
	const who = scope === "player" ? (id ?? "") : "";
	const missions = MISSIONS.filter((mission) => {
		if (scope === "map" && id) {
			return mission.mapId === id;
		}
		if (scope === "mission" && id) {
			return mission.id === id;
		}
		return true;
	});
	const runs = missions.map((mission) => ({ mission, run: missionRun(mission, who) }));
	const played = runs.filter(({ run }) => run.attempts > 0);
	const mapIds = [...new Set(played.map(({ mission }) => mission.mapId))];
	const byAttempts = (a: CompetitiveLine, b: CompetitiveLine) =>
		b.attempts - a.attempts || a.key.localeCompare(b.key);
	return {
		generatedAt: new Date().toISOString(),
		id,
		maps: mapIds
			.map((mapId) =>
				line(
					mapId,
					mapId,
					played.filter(({ mission }) => mission.mapId === mapId).map(({ run }) => run)
				)
			)
			.sort(byAttempts)
			.slice(0, 50),
		missions: played
			.map(({ mission, run }) => line(mission.id, mission.mapId, [run]))
			.sort(byAttempts)
			.slice(0, 50),
		overall: line(
			"all",
			null,
			played.map(({ run }) => run)
		),
		scope,
	};
}

function mapSheet(mapId: string): MapTotalsSheet {
	const missions: MissionTotals[] = MISSIONS.filter(
		(mission) => mission.mapId === mapId
	)
		.map((mission) => ({ mission: mission.id, ...missionRun(mission).totals }))
		.filter((entry) => entry.runs > 0);
	return {
		generatedAt: new Date().toISOString(),
		map: { map: mapId, ...sum(missions) },
		missions,
	};
}

function board(): MapTotalsBoard {
	const mapIds = [...new Set(MISSIONS.map((mission) => mission.mapId))];
	const maps: MapTotals[] = mapIds
		.map((mapId) => mapSheet(mapId).map)
		.filter((entry) => entry.runs > 0)
		.sort((a, b) => b.runs - a.runs || a.map.localeCompare(b.map))
		.slice(0, 100);
	return { generatedAt: new Date().toISOString(), maps, total: sum(maps) };
}

export function handleMockStats(
	request: Request
): MockAnswer | null {
	const { pathname, searchParams } = new URL(request.url);
	if (!pathname.startsWith("/api/renown/stats/") || request.method !== "GET") {
		return null;
	}
	if (mode === "closed") {
		return refuse("Not found", 404);
	}
	if (pathname === "/api/renown/stats/maps") {
		return ok(board());
	}
	const map = pathname.match(/^\/api\/renown\/stats\/maps\/([a-z0-9_]{1,64})$/);
	if (map?.[1]) {
		return ok(mapSheet(map[1]));
	}
	if (pathname === "/api/renown/stats/competitive") {
		const scope = COMPETITIVE_SCOPES.find(
			(entry) => entry === (searchParams.get("scope") ?? "map")
		);
		const id = searchParams.get("id") || null;
		if (!scope || (scope === "player" && !id)) {
			return refuse("Invalid stats query", 400);
		}
		return ok(competitive(scope, id));
	}
	return refuse("Not found", 404);
}
