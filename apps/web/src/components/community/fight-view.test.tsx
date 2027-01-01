import { beforeAll, describe, expect, test } from "bun:test";
import {
	type CommunityGoalDefinition,
	communityGoalsFor,
	computeCommunityGoal,
	DEFAULT_COMMUNITY_GOALS,
} from "@renown/game-data";
import { renderToStaticMarkup } from "react-dom/server";

import { placeUrl, readPlace } from "./fight-place";
import { fightStops, nextStop, stopMarks } from "./fight-track";
import type { GoalView as GoalViewType } from "./goal-view";
import type { CommunityGoalEntry } from "./use-community-goals";

// The community fight's page (goal-view.tsx): a part with nothing to show is
// not there, one Play button at most, the vote only while it is open, and
// the fight's end says how it ended. Also where the merc is in the address
// (fight-place.ts) and the stop they work toward (fight-track.ts).

let GoalView: typeof GoalViewType;

beforeAll(async () => {
	// The web env needs an API address to load.
	process.env.NEXT_PUBLIC_SERVER_URL = "http://localhost:8787";
	({ GoalView } = await import("./goal-view"));
}, 30_000);

/** Mid-December 2026: Saint Nickel and a weekly boss both run. */
const NOW = Date.parse("2026-12-09T12:00:00Z");
const { season } = communityGoalsFor(DEFAULT_COMMUNITY_GOALS, NOW);

const ME = { bySource: {}, damage: 4396, rank: 4, vote: null };

const BALLOT = {
	closesAt: "2026-12-10T12:00:00Z",
	counts: { calm: 1, storm: 3 },
	open: true,
	options: [
		{
			damageMultiplier: 1,
			id: "calm",
			line: "",
			name: "Calm",
			regenMultiplier: 0.5,
		},
		{
			damageMultiplier: 2,
			id: "storm",
			line: "",
			name: "Storm",
			regenMultiplier: 1.5,
		},
	],
	week: 1,
	winner: null,
};

function entryOf(
	state: Partial<CommunityGoalEntry["state"]> = {},
	change: Partial<CommunityGoalEntry> = {},
	definition: CommunityGoalDefinition = season
): CommunityGoalEntry {
	return {
		contributors: 27,
		definition,
		me: null,
		state: { ...computeCommunityGoal(definition, [], NOW), ...state },
		top: [],
		...change,
	};
}

function render(
	entry: CommunityGoalEntry,
	authenticated = entry.me !== null,
	onRetry?: () => void
) {
	return renderToStaticMarkup(
		<GoalView
			authenticated={authenticated}
			bosses={null}
			entry={entry}
			festive={false}
			more={null}
			now={NOW}
			onMore={() => undefined}
			onRetry={onRetry}
			onVote={async () => true}
		/>
	);
}

const count = (html: string, part: string) => html.split(part).length - 1;

describe("the community fight's page", () => {
	test("one Play button, in the first order", () => {
		const html = render(entryOf());
		expect(count(html, "cf-play")).toBe(1);
		expect(html.indexOf("is-main")).toBeLessThan(html.indexOf("cf-play"));
		expect(html).toContain("This week&#x27;s orders");
	});

	test("a guest is asked to sign in, not told a number", () => {
		const html = render(entryOf({ ballot: null }));
		expect(html).toContain("Your hits count. Sign in to keep them.");
		expect(html).toContain("/api/auth/steam");
		expect(html).not.toContain("damage dealt");
	});

	test("a merc sees their damage, their place and the next reward", () => {
		const html = render(entryOf({}, { me: ME }));
		expect(html).toContain("4,396");
		expect(html).toContain("4th");
		expect(html).toContain("of 27 mercs");
		expect(html).toContain("damage to go");
		expect(html).not.toContain("Sign in");
	});

	test("a merc who has not hit yet has no place", () => {
		const html = render(entryOf({}, { me: { ...ME, damage: 0, rank: null } }));
		expect(html).not.toContain("mercs</dt>");
		expect(html).toContain("Land a hit");
	});

	test("signed in with the merc's part on its way: no sign-in button", () => {
		const html = render(entryOf({ ballot: BALLOT }), true);
		expect(html).not.toContain("Sign in");
		expect(html).toContain("Counting your damage");
	});

	test("the merc's part did not come: says so and offers another try", () => {
		const html = render(entryOf(), true, () => undefined);
		expect(html).toContain("Could not load your damage.");
		expect(html).toContain("Try again");
		expect(html).not.toContain("Counting your damage");
	});

	test("a failed ask keeps the merc's own numbers on the page", () => {
		const html = render(entryOf({}, { me: ME }), true, () => undefined);
		expect(html).toContain("4,396");
		expect(html).not.toContain("Could not load");
	});

	test("an account without Steam is asked to connect it, not kept waiting", () => {
		const html = render(
			entryOf({ ballot: BALLOT }, { needsSteam: true }),
			true
		);
		expect(html).not.toContain("Counting your damage");
		expect(html).not.toContain("Sign in");
		expect(html).toContain("Connect Steam to keep them.");
		expect(count(html, "/api/auth/steam?link=1")).toBe(2);
	});

	test("the vote is there only while it is open", () => {
		expect(render(entryOf({ ballot: null }))).not.toContain("cf-vote");
		expect(
			render(entryOf({ ballot: { ...BALLOT, open: false } }))
		).not.toContain("cf-vote");
		expect(render(entryOf({ ballot: BALLOT }))).toContain("cf-vote");
	});

	test("a guest signs in to vote; a merc votes; then both counts show", () => {
		const guest = render(entryOf({ ballot: BALLOT }));
		expect(count(guest, "/api/auth/steam")).toBe(2);
		expect(guest).not.toContain("Vote for");
		const merc = render(entryOf({ ballot: BALLOT }, { me: ME }));
		expect(count(merc, "Vote for")).toBe(2);
		expect(merc).not.toContain("3 votes");
		const voted = render(
			entryOf({ ballot: BALLOT }, { me: { ...ME, vote: "storm" } })
		);
		expect(voted).toContain("Your vote: Storm");
		expect(voted).toContain("Vote for Calm");
		expect(voted).toContain("3 votes");
		expect(voted).toContain("1 vote<");
	});

	test("the end: a stamp, no orders, boosts, clock, phase or Play", () => {
		for (const [status, stamp, heading] of [
			["defeated", "Defeated", "It fell"],
			["escaped", "Got away", "It got away"],
		] as const) {
			const html = render(entryOf({ ballot: BALLOT, status }, { me: ME }));
			expect(html).toContain(stamp);
			expect(html).toContain(heading);
			for (const gone of [
				"cf-orders",
				"cf-boosts",
				"cf-clock",
				"cf-phase",
				"cf-play",
				"cf-vote",
				"is-next",
			]) {
				expect(html).not.toContain(gone);
			}
		}
	});

	test("plates lie over the one bar and put their own number on it", () => {
		const html = render(
			entryOf({ plates: { hp: 5000, max: 10_000, name: "gift plates" } })
		);
		expect(html).toContain("cf-bar__plates");
		expect(html).toContain("Gift plates 5,000");
		expect(count(html, 'class="cf-bar ')).toBe(1);
	});
});

describe("the fight's place in the address", () => {
	const HREF = "https://renown.tf/contracts?x=1#community-goal";

	test("keeps the path, the other query and the tab's hash", () => {
		const url = placeUrl(HREF, { boss: "weekly", more: "phases" });
		expect(url).toBe("/contracts?x=1&boss=weekly&more=phases#community-goal");
		expect(readPlace(new URL(url, HREF).search)).toEqual({
			boss: "weekly",
			more: "phases",
		});
	});

	test("null drops a value and an unknown tab is no tab", () => {
		const open = `https://renown.tf${placeUrl(HREF, { more: "orders" })}`;
		expect(placeUrl(open, { more: null })).toBe(
			"/contracts?x=1#community-goal"
		);
		expect(readPlace("?more=nothing")).toEqual({ boss: null, more: null });
	});
});

describe("the stop a merc works toward", () => {
	const stops = fightStops(season);

	test("starts with the first hit, then counts up to each tier", () => {
		expect(nextStop(stops, 0, false)?.line).toBe("Land a hit");
		const [, second, third] = stops;
		if (!(second && third)) {
			throw new Error("The season boss has no tiers");
		}
		const half = (second.at + third.at) / 2;
		const next = nextStop(stops, half, false);
		expect(next?.title).toBe(`Next: ${third.title}`);
		expect(next?.share).toBeCloseTo(0.5);
	});

	test("past the last one, or once the fight is over, it is the last reached", () => {
		expect(nextStop(stops, 1e9, false)).toMatchObject({
			share: null,
			title: stops.at(-1)?.title,
		});
		expect(nextStop(stops, 1, true)?.title).toBe(stops[0]?.title);
		expect(nextStop(stops, 0, true)).toBeNull();
	});

	test("only one stop is next, and none once the fight is over", () => {
		const marks = (over: boolean) =>
			stopMarks(stops, 1, over).map(({ mark }) => mark);
		expect(marks(false).filter((mark) => mark === "next")).toHaveLength(1);
		expect(marks(true)).not.toContain("next");
	});
});
