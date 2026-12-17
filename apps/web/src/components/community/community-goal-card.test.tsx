import { beforeAll, describe, expect, test } from "bun:test";
import { existsSync } from "node:fs";
import { join } from "node:path";
import {
	type CommunityGoalDefinition,
	communityGoalsFor,
	computeCommunityGoal,
	DEFAULT_COMMUNITY_GOALS,
	ROTATION_BOSS_ROBOT_IDS,
	robotById,
} from "@renown/game-data";
import { renderToStaticMarkup } from "react-dom/server";

import { bossHat } from "./boss-hat";
import {
	BOSS_PORTRAIT_ART,
	BOSS_PORTRAIT_ROBOT_IDS,
	bossPortrait,
} from "./boss-portrait";
import type { GoalCard as GoalCardType } from "./community-goal-card";
import { fmt } from "./community-words";
import { type GoalFeed, headlineGoal, headlineReward } from "./goal-card-pick";
import type { CommunityGoalEntry } from "./use-community-goals";

// The goal card in the lobby's Today list, on the Contracts tab and on the
// phone strip shows a goal only when the API answered and that goal runs
// now. Loading, a failed ask or no running goal: no card at all. On
// Contracts the card opens the fight's dialog; elsewhere it links to it.
// In the Today list it is a poster: the boss's picture (one on disk for
// every boss the goals can name), the bar with its numbers, the numbers as
// tiles and the prize as art.

let GoalCard: typeof GoalCardType;
let tileNumber: (value: number) => string;

beforeAll(async () => {
	// The web env needs an API address to load.
	process.env.NEXT_PUBLIC_SERVER_URL = "http://localhost:8787";
	({ GoalCard } = await import("./community-goal-card"));
	({ tileNumber } = await import("./goal-poster"));
}, 30_000);

const PUBLIC = join(import.meta.dir, "../../../public");

const TIME_LEFT = /\d+d \d+h left/;
const RANK_THREE = /#(<!-- -->)?3/;

/** Mid-December 2026: Saint Nickel and a weekly boss both run. */
const NOW = Date.parse("2026-12-09T12:00:00Z");

function entryOf(
	definition: CommunityGoalDefinition,
	at: number = NOW
): CommunityGoalEntry {
	return {
		contributors: 5,
		definition,
		me: null,
		state: computeCommunityGoal(definition, [], at),
		top: [],
	};
}

const { season, weekly } = communityGoalsFor(DEFAULT_COMMUNITY_GOALS, NOW);
const SEASON = entryOf(season);
const WEEKLY = entryOf(weekly);

function render(
	feed: GoalFeed,
	place: "board" | "strip" | "today",
	festive = false
) {
	return renderToStaticMarkup(
		<GoalCard
			feed={feed}
			festive={festive}
			now={NOW}
			onOpen={place === "board" ? () => undefined : undefined}
			place={place}
		/>
	);
}

describe("which goal the card shows", () => {
	test("the running season boss, before the weekly one", () => {
		expect(SEASON.state.status).toBe("active");
		const feed: GoalFeed = { goals: [WEEKLY, SEASON], load: "live" };
		expect(headlineGoal(feed, NOW)?.definition.id).toBe(season.id);
	});

	test("the weekly boss when it is the only one running", () => {
		const feed: GoalFeed = { goals: [WEEKLY], load: "live" };
		expect(headlineGoal(feed, NOW)?.definition.id).toBe(weekly.id);
	});

	test("nothing while the API is still asked", () => {
		expect(headlineGoal({ goals: [], load: "loading" }, NOW)).toBeNull();
	});

	test("nothing when the API failed, even with goals held", () => {
		expect(headlineGoal({ goals: [SEASON], load: "offline" }, NOW)).toBeNull();
	});

	test("nothing when the API runs no goal", () => {
		expect(headlineGoal({ goals: [], load: "live" }, NOW)).toBeNull();
	});

	test("nothing for a goal that is over, down or not started", () => {
		const after = Date.parse(season.endsAt) + 1;
		expect(headlineGoal({ goals: [SEASON], load: "live" }, after)).toBeNull();
		const down: CommunityGoalEntry = {
			...SEASON,
			state: { ...SEASON.state, status: "defeated" },
		};
		expect(headlineGoal({ goals: [down], load: "live" }, NOW)).toBeNull();
		const before = Date.parse(season.startsAt) - 1;
		const upcoming = entryOf(season, before);
		expect(upcoming.state.status).not.toBe("active");
		expect(
			headlineGoal({ goals: [upcoming], load: "live" }, before)
		).toBeNull();
	});

	test("the reward is what everyone gets for the win, an item first", () => {
		const reward = headlineReward(season);
		const items = season.rewards.filter(
			(entry) =>
				entry.when === "defeat" &&
				entry.who === "everyone" &&
				entry.kind !== "xp"
		);
		expect(reward?.name).toBe(items[0]?.name ?? season.rewards[0]?.name);
		expect(reward?.more).toBe(season.rewards.length - 1);
		expect(reward?.kind).toBe(items[0]?.kind ?? "xp");
		const kinds = new Set(season.rewards.map((entry) => entry.kind));
		for (const kind of reward?.moreKinds ?? []) {
			expect(kinds.has(kind)).toBe(true);
		}
		expect(new Set(reward?.moreKinds).size).toBe(reward?.moreKinds.length);
	});
});

describe("the card on screen", () => {
	const live: GoalFeed = { goals: [WEEKLY, SEASON], load: "live" };

	test("board: the boss, its art, its bar, the mercs, the reward and the time", () => {
		const html = render(live, "board");
		expect(html).toContain(season.boss.name);
		expect(html).toContain('class="rhd gc__art"');
		expect(html).toContain('role="meter"');
		expect(html).toContain(headlineReward(season)?.name ?? "missing");
		expect(html).toMatch(TIME_LEFT);
		expect(html).toContain("<dt>Mercs</dt>");
		expect(html).toContain("in the fight");
	});

	test("today: a poster with the boss's picture, its bar and numbers, the mercs, the prize and the time", () => {
		const html = render(live, "today");
		expect(html).toContain(season.boss.name);
		expect(html).toContain(
			`src="${BOSS_PORTRAIT_ART}/${season.boss.robotId}.webp"`
		);
		expect(html).not.toContain("gp__garland");
		expect(html).toContain('role="meter"');
		expect(html).toContain('class="cg-bar__hp"');
		expect(html).toContain(headlineReward(season)?.name ?? "missing");
		expect(html).toContain('class="rhd gp__prize"');
		expect(html).toMatch(TIME_LEFT);
		expect(html).toContain("</svg>Mercs</dt>");
		// The Contracts card keeps its own words.
		expect(html).not.toContain("gc__facts");
	});

	test("today, in the festive season: the lights, and the boss in its hat", () => {
		const html = render(live, "today", true);
		expect(html).toContain("gp__garland");
		expect(html).toContain(
			`src="${BOSS_PORTRAIT_ART}/${season.boss.robotId}-hat.webp"`
		);
	});

	test("today: a guest sees the boss's phase; a signed-in merc their rank and damage", () => {
		const guest = render(live, "today");
		expect(guest).toContain("</svg>Phase</dt>");
		expect(guest).not.toContain("</svg>Your damage</dt>");
		const mine: CommunityGoalEntry = {
			...SEASON,
			me: { bySource: {}, damage: 1234, rank: 3, vote: null },
		};
		const html = render({ goals: [mine], load: "live" }, "today");
		expect(html).toContain("</svg>Your rank</dt>");
		expect(html).toMatch(RANK_THREE);
		expect(html).toContain("</svg>Your damage</dt>");
		expect(html).toContain(fmt(1234));
		expect(html).not.toContain("</svg>Phase</dt>");
		const fresh: CommunityGoalEntry = {
			...SEASON,
			me: { bySource: {}, damage: 0, rank: null, vote: null },
		};
		const none = render({ goals: [fresh], load: "live" }, "today");
		expect(none).toContain("</svg>Your damage</dt>");
		expect(none).not.toContain("</svg>Your rank</dt>");
	});

	test("today: a boss with no picture shows its wave icon", () => {
		const custom: CommunityGoalEntry = {
			...SEASON,
			definition: {
				...season,
				boss: { ...season.boss, robotId: "no-such-robot" },
			},
		};
		expect(bossPortrait(custom.definition, true)).toBeNull();
		const html = render({ goals: [custom], load: "live" }, "today", true);
		expect(html).toContain("gp__boss is-icon");
	});

	test("a tile's number: in full, then short", () => {
		expect(tileNumber(75)).toBe("75");
		expect(tileNumber(99_999)).toBe("99,999");
		expect(tileNumber(123_456)).toBe("123.5K");
		expect(tileNumber(1_234_567)).toBe("1.2M");
	});

	test("today: links to the fight on Contracts", () => {
		const html = render(live, "today");
		expect(html).toContain('href="/contracts#community-goal"');
		expect(html).not.toContain("community-goal-open");
	});

	test("board: a button opens the fight's dialog, no link away", () => {
		const html = render(live, "board");
		expect(html).toContain('data-testid="community-goal-open"');
		expect(html).toContain('aria-haspopup="dialog"');
		expect(html).not.toContain("community-goal-link");
		expect(html).not.toContain('href="/contracts');
	});

	test("your damage shows only to a signed-in merc", () => {
		expect(render(live, "board")).not.toContain("<dt>You</dt>");
		const mine: CommunityGoalEntry = {
			...SEASON,
			me: { bySource: {}, damage: 1234, rank: 3, vote: null },
		};
		const html = render({ goals: [mine], load: "live" }, "board");
		expect(html).toContain("<dt>You</dt>");
		expect(html).toContain(fmt(1234));
		expect(html).toMatch(RANK_THREE);
	});

	test("no mercs line before anyone has joined", () => {
		const empty: CommunityGoalEntry = { ...SEASON, contributors: 0 };
		const html = render({ goals: [empty], load: "live" }, "board");
		expect(html).not.toContain("<dt>Mercs</dt>");
	});

	test("strip: one link to the goal with its bar and time", () => {
		const html = render(live, "strip");
		expect(html.startsWith("<a")).toBe(true);
		expect(html).toContain('href="/contracts#community-goal"');
		expect(html).toContain(season.boss.name);
		expect(html).toContain('role="meter"');
		expect(html).toMatch(TIME_LEFT);
	});

	for (const place of ["today", "board", "strip"] as const) {
		test(`${place}: no card while loading, after a failure, or with no goal`, () => {
			expect(render({ goals: [], load: "loading" }, place)).toBe("");
			expect(render({ goals: [SEASON], load: "offline" }, place)).toBe("");
			expect(render({ goals: [], load: "live" }, place)).toBe("");
		});
	}

	test("no card before the clock is known", () => {
		expect(
			renderToStaticMarkup(<GoalCard feed={live} now={null} place="today" />)
		).toBe("");
	});
});

describe("the boss's picture", () => {
	const robotIds = new Set([
		...ROTATION_BOSS_ROBOT_IDS,
		...DEFAULT_COMMUNITY_GOALS.map((goal) => goal.boss.robotId),
	]);

	test("every boss the goals can name has one", () => {
		for (const robotId of robotIds) {
			expect(BOSS_PORTRAIT_ROBOT_IDS.has(robotId)).toBe(true);
		}
	});

	test("each picture is on disk, as the robot is and in the season's hat", () => {
		for (const robotId of BOSS_PORTRAIT_ROBOT_IDS) {
			const plain = join(PUBLIC, BOSS_PORTRAIT_ART, `${robotId}.webp`);
			expect(existsSync(plain) ? robotId : `${robotId}: no picture`).toBe(
				robotId
			);
			if (bossHat(robotById(robotId), true)) {
				const hat = join(PUBLIC, BOSS_PORTRAIT_ART, `${robotId}-hat.webp`);
				expect(existsSync(hat) ? robotId : `${robotId}: no hat picture`).toBe(
					robotId
				);
			}
		}
	});
});
