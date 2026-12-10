import { beforeAll, describe, expect, test } from "bun:test";
import {
	type CommunityGoalDefinition,
	communityGoalsFor,
	computeCommunityGoal,
	DEFAULT_COMMUNITY_GOALS,
} from "@renown/game-data";
import { renderToStaticMarkup } from "react-dom/server";

import type { GoalCard as GoalCardType } from "./community-goal-card";
import { fmt } from "./community-words";
import { type GoalFeed, headlineGoal, headlineReward } from "./goal-card-pick";
import type { CommunityGoalEntry } from "./use-community-goals";

// The goal card in the lobby's Today list, on the Contracts tab and on the
// phone strip shows a goal only when the API answered and that goal runs
// now. Loading, a failed ask or no running goal: no card at all. On
// Contracts the card opens the fight's dialog; elsewhere it links to it.

let GoalCard: typeof GoalCardType;

beforeAll(async () => {
	// The web env needs an API address to load.
	process.env.NEXT_PUBLIC_SERVER_URL = "http://localhost:8787";
	({ GoalCard } = await import("./community-goal-card"));
}, 30_000);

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

function render(feed: GoalFeed, place: "board" | "strip" | "today") {
	return renderToStaticMarkup(
		<GoalCard
			feed={feed}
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
	});
});

describe("the card on screen", () => {
	const live: GoalFeed = { goals: [WEEKLY, SEASON], load: "live" };

	for (const place of ["today", "board"] as const) {
		test(`${place}: the boss, its art, its bar, the mercs, the reward and the time`, () => {
			const html = render(live, place);
			expect(html).toContain(season.boss.name);
			expect(html).toContain('class="gc__art"');
			expect(html).toContain('role="meter"');
			expect(html).toContain(headlineReward(season)?.name ?? "missing");
			expect(html).toMatch(TIME_LEFT);
			expect(html).toContain("<dt>Mercs</dt>");
			expect(html).toContain("in the fight");
		});
	}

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
