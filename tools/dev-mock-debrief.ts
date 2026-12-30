// The run report of the mock API (see dev-mock-api.ts): GET /api/renown/match
// with a debrief, the end screen of a run. Example data only.
//
//   /match?runId=example        an Advanced clear, first clear, six mercs
//   /match?runId=example-loss   a lost Expedition: no completion bonus
//   /match?runId=example-plain  an older server's answer, with no debrief
//   /match?runId=example-late   a cleared Blitz the reader joined late
//   /match?runId=example-heads  the API's answer today: no debrief, the
//                               squad's robot heads (Head count)
//   /match?runId=mock-run-...   as example: the run MOCK_POST_MATCH ended
//   Every debrief carries each merc's robot heads (dev-mock-heads.ts).
//
// A merc's playerId is their Steam id, as the API answers it: with it the
// squad stands in the hats and looks of the party's example mercs.

import type { RunSession } from "../packages/game-data/src/index";
import { DEFAULT_STATS } from "../packages/game-data/src/index";
import { type MockAnswer, ok, refuse } from "./dev-mock/answer";
import { EXAMPLE_MERC } from "./dev-mock-examples";
import { mockHeadCount, withMockHeads } from "./dev-mock-heads";

const AVATAR = null;

function run(overrides: Partial<RunSession>): RunSession {
	return {
		completed: true,
		displayName: "Example Merc",
		ducksEarned: 4,
		durationSeconds: 1846,
		id: "example-run",
		mapId: "mvm_mannworks",
		mission: "mvm_mannworks_advanced",
		mode: "rift",
		serverLabel: "Missions · Chicago",
		stars: 4,
		wave: 7,
		waveStars: [5, 4, 4, 5, 3, 4, 4],
		...overrides,
	};
}

const GOALS = [
	{
		detail: "No robot carried the bomb past the second gate.",
		id: "hold",
		label: "Hold the line",
		met: true,
		score: null,
	},
	{
		detail: "Pick up 95% of the credits the robots drop.",
		id: "cash",
		label: "Penny pincher",
		met: true,
		score: "98% of credits",
	},
	{
		detail: "Bust every Tank before it reaches the last bend.",
		id: "tanks",
		label: "Tank buster",
		met: false,
		score: "3 of 4 Tanks",
	},
];

const WIN = {
	completion: { baseXp: 600, multiplier: 2 },
	difficulty: "advanced",
	firstClear: true,
	goals: GOALS,
	pass: {
		after: { level: 32, xp: 1240, xpForLevel: 13_500 },
		before: { level: 31, xp: 9800, xpForLevel: 13_500 },
	},
	squad: [
		{
			avatarUrl: AVATAR,
			classId: "heavy",
			displayName: "Example Heavy",
			drops: [
				{
					count: 3,
					itemId: "token:class:freelance:heavy",
					kind: "token",
					source: "run",
				},
				{
					count: 1,
					itemId: "token:weapon:mercenary:primary",
					kind: "token",
					source: "run",
				},
				{ count: 6, kind: "bars", source: "completion" },
				{
					count: 2,
					itemId: "token:class:freelance:soldier",
					kind: "token",
					source: "goal",
					goalId: "hold",
				},
				{
					count: 1,
					itemId: "token:class:mercenary:heavy",
					kind: "token",
					source: "goal",
					goalId: "cash",
				},
			],
			// EXAMPLE DATA: the proposed damage and robots for the squad lineup.
			damage: 48210,
			playerId: "76561198000000011",
			robots: 212,
			ribbon: "Most damage",
			xp: {
				completion: 1200,
				contracts: 0,
				credits: 3150,
				haul: 0,
				stars: 800,
			},
		},
		{
			avatarUrl: AVATAR,
			classId: "medic",
			displayName: "Example Medic",
			drops: [
				{
					count: 2,
					itemId: "token:class:freelance:medic",
					kind: "token",
					source: "run",
				},
				{ count: 6, kind: "bars", source: "completion" },
				{
					count: 1,
					itemId: "healing_aura",
					kind: "spell",
					source: "goal",
					goalId: "hold",
				},
				{
					count: 4,
					itemId: "token:weapon:freelance:secondary",
					kind: "token",
					source: "goal",
					goalId: "cash",
				},
			],
			damage: 6120,
			playerId: "76561198000000012",
			robots: 31,
			ribbon: "Most healing",
			xp: {
				completion: 1200,
				contracts: 400,
				credits: 3150,
				haul: 0,
				stars: 800,
			},
		},
		{
			avatarUrl: AVATAR,
			classId: "scout",
			displayName: "Example Scout",
			drops: [
				{
					count: 4,
					itemId: "token:class:freelance:scout",
					kind: "token",
					source: "run",
				},
				{ count: 6, kind: "bars", source: "completion" },
				{ count: 3, kind: "ducks", source: "goal", goalId: "hold" },
				{
					count: 1,
					itemId: "token:class:commando:scout",
					kind: "token",
					source: "goal",
					goalId: "cash",
				},
			],
			damage: 19340,
			playerId: "76561198000000014",
			robots: 118,
			ribbon: "Most credits",
			xp: {
				completion: 1200,
				contracts: 0,
				credits: 3150,
				haul: 0,
				stars: 800,
			},
		},
		{
			avatarUrl: AVATAR,
			classId: "engineer",
			displayName: "Example Engie",
			drops: [
				{
					count: 2,
					itemId: "token:class:freelance:engineer",
					kind: "token",
					source: "run",
				},
				{ count: 6, kind: "bars", source: "completion" },
				{
					count: 2,
					itemId: "token:weapon:freelance:melee",
					kind: "token",
					source: "goal",
					goalId: "hold",
				},
				{
					count: 1,
					itemId: "token:class:freelance:pyro",
					kind: "token",
					source: "goal",
					goalId: "cash",
				},
			],
			damage: 27650,
			playerId: "76561198000000013",
			robots: 164,
			ribbon: null,
			xp: {
				completion: 1200,
				contracts: 0,
				credits: 3150,
				haul: 0,
				stars: 800,
			},
		},
		{
			avatarUrl: AVATAR,
			classId: "demoman",
			displayName: "Example Demo",
			drops: [
				{
					count: 1,
					itemId: "token:class:mercenary:demoman",
					kind: "token",
					source: "run",
				},
				{ count: 6, kind: "bars", source: "completion" },
				{ count: 2, kind: "ducks", source: "goal", goalId: "hold" },
				{
					count: 2,
					itemId: "token:class:freelance:demoman",
					kind: "token",
					source: "goal",
					goalId: "cash",
				},
			],
			damage: 33480,
			playerId: "76561198000000015",
			robots: 171,
			ribbon: null,
			xp: {
				completion: 1200,
				contracts: 0,
				credits: 3150,
				haul: 0,
				stars: 800,
			},
		},
		{
			avatarUrl: AVATAR,
			classId: "soldier",
			displayName: "Example Merc",
			drops: [
				{
					count: 3,
					itemId: "token:class:freelance:soldier",
					kind: "token",
					source: "run",
				},
				{
					count: 1,
					itemId: "token:weapon:mercenary:primary",
					kind: "token",
					source: "run",
				},
				{ count: 6, kind: "bars", source: "completion" },
				{
					count: 1,
					itemId: "meteor_shower",
					kind: "spell",
					source: "goal",
					goalId: "hold",
				},
				{
					count: 1,
					itemId: "token:class:elite:soldier",
					kind: "token",
					source: "goal",
					goalId: "cash",
				},
			],
			damage: 39905,
			playerId: EXAMPLE_MERC.steamId,
			robots: 189,
			ribbon: "Tank buster",
			xp: {
				completion: 1200,
				contracts: 600,
				credits: 3150,
				haul: 0,
				stars: 800,
			},
			you: true,
		},
	],
};

const LOSS = {
	completion: null,
	difficulty: "intermediate",
	firstClear: false,
	goals: [
		{ ...GOALS[0], met: false, score: "Bomb reached the hatch" },
		{ ...GOALS[1], met: true },
	],
	pass: {
		after: { level: 31, xp: 11_900, xpForLevel: 13_500 },
		before: { level: 31, xp: 9800, xpForLevel: 13_500 },
	},
	squad: [
		{
			classId: "pyro",
			displayName: "Example Pyro",
			drops: [
				{
					count: 2,
					itemId: "token:class:freelance:pyro",
					kind: "token",
					source: "run",
				},
				{
					count: 1,
					itemId: "token:class:freelance:spy",
					kind: "token",
					source: "goal",
					goalId: "cash",
				},
			],
			playerId: "76561198000000021",
			ribbon: null,
			xp: { credits: 1700, stars: 200 },
		},
		{
			classId: "soldier",
			displayName: "Example Merc",
			drops: [
				{
					count: 1,
					itemId: "token:class:freelance:soldier",
					kind: "token",
					source: "run",
				},
				{ count: 2, kind: "ducks", source: "goal", goalId: "cash" },
			],
			playerId: EXAMPLE_MERC.steamId,
			ribbon: "Most damage",
			xp: { credits: 1700, stars: 200, contracts: 200 },
			you: true,
		},
	],
};

/** The answer to GET /api/renown/match, or null when it is another path. */
export function handleMockMatch(
	pathname: string,
	searchParams: URLSearchParams,
	signedIn: boolean
): MockAnswer | null {
	if (pathname !== "/api/renown/match") {
		return null;
	}
	if (!signedIn) {
		return refuse("Authentication required", 401);
	}
	const runId = searchParams.get("runId");
	// The run the post-match mock (dev-mock-post-match.ts) just ended reads
	// as the example clear, so its Next match dock shows on /match.
	if (runId === "example" || runId?.startsWith("mock-run-")) {
		return ok({
			debrief: withMockHeads(WIN),
			run: run({}),
			stats: DEFAULT_STATS,
		});
	}
	if (runId === "example-loss") {
		return ok({
			debrief: withMockHeads(LOSS),
			run: run({
				completed: false,
				durationSeconds: 1210,
				mapId: "mvm_rottenburg",
				mission: "mvm_rottenburg_advanced",
				mode: "expedition",
				serverLabel: "Expeditions · Chicago",
				stars: 2,
				wave: 4,
				waveStars: [4, 3, 2],
			}),
			stats: DEFAULT_STATS,
		});
	}
	if (runId === "example-plain") {
		return ok({ run: run({}), stats: DEFAULT_STATS });
	}
	if (runId === "example-late") {
		return ok({
			run: run({
				completed: false,
				scoreboard: {
					creditsCollected: 734,
					damage: 512,
					healing: 207,
					points: 412,
					supportPoints: 95,
					tankDamage: 618,
				},
				squadCompleted: true,
				waveStars: [5, 3, 4, 4],
				waveStarsFrom: 4,
			}),
			stats: DEFAULT_STATS,
		});
	}
	if (runId === "example-heads") {
		return ok({
			headCount: mockHeadCount(WIN),
			run: run({}),
			squad: [],
			stats: DEFAULT_STATS,
		});
	}
	return refuse("Match record not found", 404);
}
