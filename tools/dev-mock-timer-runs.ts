// The example world of the timer mock (see dev-mock-timer.ts): the mercs,
// the missions and tracks, and about 140 runs over the last 50 days, built
// the same way each time from a fixed seed. EXAMPLE DATA ONLY.

import type {
	TimerInvalid,
	TimerSquadMember,
	TimerTrack,
} from "../packages/game-data/src/index";
import {
	MVM_MISSIONS,
	TIMER_TRACKS,
	WORKSHOP_MISSIONS,
} from "../packages/game-data/src/index";
import { choose, parkMiller } from "./dev-mock/random";
import { DAY } from "./dev-mock/time";
import { EXAMPLE_MERC } from "./dev-mock-examples";

export const SEASON_ID = "season-0";
const NOW = Date.now();
/** Season 0 began 30 days ago in this example world. */
export const SEASON_START = NOW - 30 * DAY;
/** MOCK_TIMER: open (the default), empty or closed. */
export const timerMode = process.env.MOCK_TIMER ?? "open";

export const ME: TimerSquadMember = {
	displayName: EXAMPLE_MERC.displayName,
	fromStart: true,
	steamId: EXAMPLE_MERC.steamId,
};

const CLASSES = [
	"Scout",
	"Soldier",
	"Pyro",
	"Demo",
	"Heavy",
	"Engie",
	"Medic",
	"Sniper",
	"Spy",
];

/** 60 example mercs, plus the signed-in example merc. */
const MERCS: TimerSquadMember[] = Array.from({ length: 60 }, (_, index) => {
	const round = Math.floor(index / CLASSES.length);
	return {
		displayName: `Example ${CLASSES[index % CLASSES.length]}${round > 0 ? ` ${round + 1}` : ""}`,
		fromStart: true,
		steamId: `765611980000001${String(index).padStart(2, "0")}`,
	};
});

/** Example boards: a mission from the catalog and how many runs each track has. */
const BOARDS: {
	popfile: string;
	runs: Partial<Record<TimerTrack, number>>;
}[] = [
	{ popfile: "mvm_decoy", runs: { blitz: 6, elite: 4, mission: 70 } },
	{ popfile: "mvm_coaltown_advanced", runs: { blitz: 5, mission: 9 } },
	{ popfile: "mvm_mannworks_advanced", runs: { elite: 3, mission: 8 } },
	{ popfile: "mvm_bigrock_advanced2", runs: { blitz: 0, mission: 6 } },
	{ popfile: "mvm_mannhattan", runs: { elite: 0, mission: 7 } },
	{ popfile: "mvm_rottenburg", runs: { blitz: 4, elite: 2, mission: 7 } },
	// Has a real run, so its live page is open for the pictures of site-shots.
	{ popfile: "mvm_waterfront_rc4", runs: { mission: 12 } },
];

export interface Route {
	mapId: string;
	missionId: string;
	startWave: number;
	title: string;
	track: TimerTrack;
	/** Waves on this route. */
	waves: number;
}

export interface Run {
	at: number;
	/** Lost waves the squad played again; not in the splits. */
	lostTries: number;
	missionId: string;
	runId: string;
	splitsMs: number[];
	squad: TimerSquadMember[];
	track: TimerTrack;
}

/** The same example numbers on every start. */
const random = parkMiller(20_261_128);

function squadSize(): number {
	const roll = random();
	if (roll < 0.16) {
		return 1;
	}
	if (roll < 0.36) {
		return 2;
	}
	if (roll < 0.7) {
		return 3 + Math.floor(random() * 2);
	}
	return 5 + Math.floor(random() * 2);
}

export const ROUTES: Route[] = BOARDS.flatMap((board) => {
	const mission = [...MVM_MISSIONS, ...WORKSHOP_MISSIONS].find(
		(entry) => entry.popfile === board.popfile
	);
	if (!mission) {
		throw new Error(`Example mission is not in the catalog: ${board.popfile}`);
	}
	return TIMER_TRACKS.filter((track) => track in board.runs).map((track) => {
		const startWave = track === "blitz" ? Math.max(1, mission.waves - 2) : 1;
		return {
			mapId: mission.mapId,
			missionId: board.popfile,
			startWave,
			title: mission.name,
			track,
			waves: mission.waves - startWave + 1,
		};
	});
});

export function routeOf(
	missionId: string,
	track: TimerTrack
): Route | undefined {
	return ROUTES.find(
		(route) => route.missionId === missionId && route.track === track
	);
}

/** Example classes for squads and the podium (example data). */
export const MOCK_CLASSES = [
	"soldier",
	"heavy",
	"medic",
	"scout",
	"engineer",
	"demoman",
] as const;

function makeRuns(): Run[] {
	if (timerMode === "empty") {
		return [];
	}
	const runs: Run[] = [];
	let serial = 100;
	for (const board of BOARDS) {
		for (const [track, count = 0] of Object.entries(board.runs) as [
			TimerTrack,
			number,
		][]) {
			const route = routeOf(board.popfile, track);
			if (!route) {
				continue;
			}
			const perWave =
				(track === "blitz" ? 168_000 : 132_000) *
				(track === "elite" ? 1.24 : 1);
			for (let index = 0; index < count; index += 1) {
				// Later runs are a little faster, so records fall over time.
				const progress = count > 1 ? index / (count - 1) : 1;
				const at =
					NOW - 50 * DAY + progress * 49.6 * DAY + random() * 0.4 * DAY;
				// The signed-in example merc is in some runs, a little slower.
				const withMe = random() < 0.08;
				const pace = withMe ? 1.05 : 1;
				let elapsed = 0;
				const splitsMs = Array.from({ length: route.waves }, () => {
					elapsed += Math.round(
						perWave * pace * (0.88 + random() * 0.24) * (1 - 0.04 * progress)
					);
					return elapsed;
				});
				const size = squadSize();
				const members = new Map<string, TimerSquadMember>();
				if (withMe) {
					members.set(ME.steamId, ME);
				}
				while (members.size < size) {
					const merc = choose(random, MERCS);
					members.set(merc.steamId, {
						...merc,
						classId: MOCK_CLASSES[members.size % MOCK_CLASSES.length],
						fromStart: true,
					});
				}
				const squad = [...members.values()];
				// Sometimes a merc joined after the first wave.
				if (squad.length > 2 && random() < 0.25) {
					const late = squad.at(-1);
					if (late && late.steamId !== ME.steamId) {
						squad[squad.length - 1] = { ...late, fromStart: false };
					}
				}
				serial += 1 + Math.floor(random() * 40);
				runs.push({
					at,
					lostTries: serial % 4 === 0 ? 1 + (serial % 3) : 0,
					missionId: board.popfile,
					runId: `example-chicago-0${1 + (serial % 3)}:${String(serial).padStart(6, "0")}`,
					splitsMs,
					squad,
					track,
				});
			}
		}
	}
	return runs.sort((a, b) => a.at - b.at);
}


export const RUNS = makeRuns();

export interface InvalidRun extends Run {
	invalid: TimerInvalid;
}

const INVALID_EXAMPLES: readonly TimerInvalid[] = [
	{ reason: "cash", wave: 3 },
	{ reason: "god", wave: 0 },
	{ reason: "skipped", wave: 2 },
	{ reason: "staff", wave: 0 },
];

/** Example runs that do not count: every seventh one again, a day later and
 *  faster. They stay out of RUNS, so no board or record knows them. */
export const INVALID_RUNS: readonly InvalidRun[] = RUNS.filter(
	(_, index) => index % 7 === 3
).map((run, index) => ({
	...run,
	at: Math.min(run.at + DAY, NOW),
	invalid: INVALID_EXAMPLES[index % INVALID_EXAMPLES.length] ?? {
		reason: "command",
		wave: 1,
	},
	runId: `${run.runId}-invalid`,
	splitsMs: run.splitsMs.map((split) => Math.round(split * 0.7)),
}));

export function finishedAt(run: Run): string {
	return new Date(run.at).toISOString();
}

export function timeOf(run: Run): number {
	return run.splitsMs.at(-1) ?? 0;
}

/** The squad members who were there from the first wave. */
export function finishersOf(run: Run): TimerSquadMember[] {
	return run.squad.filter((merc) => merc.fromStart);
}
