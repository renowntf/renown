// The example pool of the rotation mock (see dev-mock-rotation.ts): the
// contract shapes, the daily orders and weekly operations they are drawn
// from, and the pay. EXAMPLE DATA ONLY: Engineering owns the real pool and
// payout rules.

export interface MockReward {
	metalScrap: number;
	xp: number;
}

export interface MockContract {
	completedAt?: string;
	description: string;
	goal: number;
	id: string;
	mapId?: string;
	missionId?: string;
	progress: number;
	reward: MockReward;
	statKey: string;
	title: string;
}

export interface Template {
	describe: (goal: number, place: string) => string;
	goals: readonly number[];
	key: string;
	/** Tied to a map, to a mission, or played anywhere. */
	scope: "any" | "map" | "mission";
	statKey: string;
	title: string;
	xp: number;
}

export const DAILY_POOL: readonly Template[] = [
	{
		describe: (goal, place) => `Collect ${goal.toLocaleString("en-US")} credits on ${place}.`,
		goals: [1200, 1800, 2400],
		key: "credits",
		scope: "map",
		statKey: "creditsCollected",
		title: "Payroll run",
		xp: 600,
	},
	{
		describe: (goal) => `Destroy ${goal} robots on any Renown server.`,
		goals: [80, 120, 150],
		key: "robots",
		scope: "any",
		statKey: "robotsKilled",
		title: "Scrap the line",
		xp: 500,
	},
	{
		describe: (goal) => `Destroy ${goal} giant robots.`,
		goals: [3, 5, 8],
		key: "giants",
		scope: "any",
		statKey: "giantsKilled",
		title: "Giant problem",
		xp: 650,
	},
	{
		describe: (goal, place) =>
			goal === 1 ? `Help destroy a tank on ${place}.` : `Help destroy ${goal} tanks on ${place}.`,
		goals: [1, 2],
		key: "tanks",
		scope: "map",
		statKey: "tanksDestroyed",
		title: "Tank buster",
		xp: 700,
	},
	{
		describe: (goal) => `Destroy ${goal} Sentry Busters before they go off.`,
		goals: [2, 3],
		key: "busters",
		scope: "any",
		statKey: "sentryBustersDestroyed",
		title: "Buster duty",
		xp: 600,
	},
	{
		describe: (goal) => `Reset the bomb ${goal} times.`,
		goals: [3, 5],
		key: "resets",
		scope: "any",
		statKey: "bombResets",
		title: "Hold the line",
		xp: 600,
	},
	{
		describe: (goal, place) => `Clear ${goal} waves of ${place}.`,
		goals: [3, 4, 5],
		key: "waves",
		scope: "mission",
		statKey: "wavesCleared",
		title: "Wave after wave",
		xp: 700,
	},
	{
		describe: (goal) => `Revive ${goal} teammates.`,
		goals: [3, 5],
		key: "revives",
		scope: "any",
		statKey: "revives",
		title: "Second wind",
		xp: 550,
	},
	{
		describe: (goal) => `Heal ${goal.toLocaleString("en-US")} health.`,
		goals: [5000, 8000],
		key: "healing",
		scope: "any",
		statKey: "healing",
		title: "Field dressing",
		xp: 550,
	},
	{
		describe: (goal) => `Earn ${goal} assists.`,
		goals: [20, 30],
		key: "assists",
		scope: "any",
		statKey: "assists",
		title: "Lend a hand",
		xp: 500,
	},
	{
		describe: (goal, place) => `Deal ${goal.toLocaleString("en-US")} damage on ${place}.`,
		goals: [40_000, 60_000],
		key: "damage",
		scope: "map",
		statKey: "damage",
		title: "Heavy hitter",
		xp: 600,
	},
	{
		describe: (_goal, place) => `Complete ${place}.`,
		goals: [1],
		key: "mission",
		scope: "mission",
		statKey: "missionsCompleted",
		title: "Finish the job",
		xp: 900,
	},
];

export const WEEKLY_POOL: readonly Template[] = [
	{
		describe: (goal) => `Complete ${goal} missions on any map.`,
		goals: [3, 4],
		key: "missions",
		scope: "any",
		statKey: "missionsCompleted",
		title: "Mission tour",
		xp: 3500,
	},
	{
		describe: (goal) => `Clear ${goal} waves.`,
		goals: [25, 30],
		key: "waves",
		scope: "any",
		statKey: "wavesCleared",
		title: "Long shift",
		xp: 3000,
	},
	{
		describe: (goal) => `Destroy ${goal} tanks.`,
		goals: [6, 8],
		key: "tanks",
		scope: "any",
		statKey: "tanksDestroyed",
		title: "Tank yard",
		xp: 3000,
	},
	{
		describe: (goal) => `Destroy ${goal} giant robots.`,
		goals: [25, 30],
		key: "giants",
		scope: "any",
		statKey: "giantsKilled",
		title: "Giant hunt",
		xp: 3000,
	},
	{
		describe: (goal, place) => `Collect ${goal.toLocaleString("en-US")} credits on ${place}.`,
		goals: [12_000, 15_000],
		key: "credits",
		scope: "map",
		statKey: "creditsCollected",
		title: "Bankroll",
		xp: 2500,
	},
	{
		describe: (goal) => `Destroy ${goal} robots.`,
		goals: [800, 1000],
		key: "robots",
		scope: "any",
		statKey: "robotsKilled",
		title: "Scrapyard",
		xp: 2500,
	},
	{
		describe: (_goal, place) => `Complete ${place} with your squad.`,
		goals: [1],
		key: "operation",
		scope: "mission",
		statKey: "missionsCompleted",
		title: "Operation",
		xp: 4000,
	},
	{
		describe: (goal) => `Destroy ${goal} Sentry Busters.`,
		goals: [10, 12],
		key: "busters",
		scope: "any",
		statKey: "sentryBustersDestroyed",
		title: "Buster sweep",
		xp: 2500,
	},
	{
		describe: (goal) => `Reset the bomb ${goal} times.`,
		goals: [15, 20],
		key: "resets",
		scope: "any",
		statKey: "bombResets",
		title: "Bomb squad",
		xp: 2500,
	},
	{
		describe: (goal) => `Revive ${goal} teammates.`,
		goals: [15, 20],
		key: "revives",
		scope: "any",
		statKey: "revives",
		title: "Medic! Medic!",
		xp: 2500,
	},
];

/** Example pay: 1 Scrap a daily order, 1 Reclaimed (3 Scrap) an operation,
 * and a Refined (9 Scrap) for the weekly star, as fumadocs cosmetics.mdx
 * proposes. Engineering sets the real numbers. */
export const DAILY_SCRAP = 1;
export const WEEKLY_SCRAP = 3;
export const STAR_REWARD: MockReward = { metalScrap: 9, xp: 5000 };
