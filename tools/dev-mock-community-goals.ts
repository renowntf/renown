// Community goals in the mock API (see dev-mock-api.ts, game-data
// community-goals.ts and docs/community-goals). EXAMPLE DATA ONLY: the
// tallies, votes, contributors and the example merc's damage below are made
// up so previews have something to show. Nothing of it may reach the app.
//
// The Smissmas defaults are shifted in time so a preview always lands mid-
// fight, whatever today's date:
// - Saint Nickel (season) in its third week, at about 62% health, three hours
//   after a missed order repaired it (the most recent heal in the feed). Its
//   vote for the week is closed and in effect.
// - The weekly boss 14 hours into its week, with its vote still open.
//
//   MOCK_COMMUNITY=live       (default) as above
//   MOCK_COMMUNITY=defeated   the season boss went down yesterday
//   MOCK_COMMUNITY=upcoming   both start tomorrow
//   MOCK_COMMUNITY=closed     answer 404, as an API from before community goals
//
//   MOCK_WEEKLY=<0-4>         which Smissmas week's boss is the weekly one
//                             (default 2; 0 is The Fruitcake, the tank)

import type {
	CommunityGoalDefinition,
	CommunityGoalState,
	CommunityTally,
	CommunityVotes,
} from "../packages/game-data/src/index";
import {
	COMMUNITY_CLASSES,
	COMMUNITY_HOUR_MS,
	COMMUNITY_WEEK_MS,
	communityContribution,
	communityCounterKey,
	computeCommunityGoal,
	DEFAULT_COMMUNITY_GOALS,
	planCommunityGoal,
	SMISSMAS_SEASON_GOAL,
	SMISSMAS_WEEKLY_GOALS,
	validateCommunityGoal,
} from "../packages/game-data/src/index";
import { type MockAnswer, ok, readJsonBody, refuse } from "./dev-mock/answer";
import { lcg32 } from "./dev-mock/random";
import { EXAMPLE_NAMES } from "./dev-mock-examples";

const mode = process.env.MOCK_COMMUNITY ?? "live";
const weeklyIndex = Number(process.env.MOCK_WEEKLY ?? 2) || 0;

/** The example merc's share of the community's counts. */
const MY_SHARE = 0.016;

/** A goal moved in time so it starts at `start`. */
function shifted(
	goal: CommunityGoalDefinition,
	start: number
): CommunityGoalDefinition {
	const span = Date.parse(goal.endsAt) - Date.parse(goal.startsAt);
	return {
		...goal,
		endsAt: new Date(start + span).toISOString(),
		startsAt: new Date(start).toISOString(),
	};
}

function add(counts: Record<string, number>, key: string, value: number) {
	if (value > 0) {
		counts[key] = (counts[key] ?? 0) + Math.round(value);
	}
}

/**
 * Hourly example tallies from the start to `now`. `busy` scales how much the
 * community plays. Orders already due are filled except `missKey` (left at
 * 70%); orders still open are about half done.
 */
function exampleTallies(
	goal: CommunityGoalDefinition,
	now: number,
	busy: number,
	missKey: string | null,
	scale = 1
): CommunityTally[] {
	// Seeded, so the example data is the same every run.
	const random = lcg32(0xc0_ff_ee);
	const start = Date.parse(goal.startsAt);
	const plan = planCommunityGoal(goal);
	const tallies: CommunityTally[] = [];
	for (let t = start + COMMUNITY_HOUR_MS; t <= now; t += COMMUNITY_HOUR_MS) {
		const hour = new Date(t).getUTCHours();
		// Evenings in Europe and the Americas are busiest.
		const peak = 0.35 + 0.65 * Math.max(0, Math.sin(((hour - 12) / 24) * Math.PI * 2));
		const counts: Record<string, number> = {};
		const missions = busy * peak * (0.6 + random() * 1.2) * scale;
		add(counts, "missionsCompleted", missions);
		add(counts, "wavesCleared", missions * 6.5);
		add(counts, "robotsKilled", missions * 380);
		add(counts, "giantsKilled", missions * 9);
		add(counts, "tanksDestroyed", missions * 1.4);
		add(counts, "sentryBustersDestroyed", missions * 2.2);
		add(counts, "bombResets", missions * 4);
		add(counts, "revives", missions * 7);
		add(counts, "creditsCollected", missions * 6200);
		add(counts, "dutyPunches", random() * 4 * scale);
		add(counts, communityCounterKey("wavesCleared", "expeditions"), missions * 2);
		// Each class's share, for the class weak point.
		for (const cls of COMMUNITY_CLASSES) {
			const share = 0.06 + random() * 0.14;
			add(counts, communityCounterKey("robotsKilled", undefined, cls), missions * 380 * share);
			add(counts, communityCounterKey("missionsCompleted", undefined, cls), missions * share);
			add(counts, communityCounterKey("wavesCleared", undefined, cls), missions * 6.5 * share);
		}
		// The week's featured missions get about a fifth of the clears.
		const week = Math.floor((t - 1 - start) / COMMUNITY_WEEK_MS);
		for (const mission of plan.featured.featured?.[week] ?? []) {
			add(counts, communityCounterKey("missionsCompleted", mission), missions * 0.1);
		}
		tallies.push({ at: new Date(t).toISOString(), counts });
	}
	// Orders and bulletins: one tally in the middle of each window that
	// fills it (or 70% for the miss, about half for one still open).
	for (const order of plan.objectives) {
		const opens = Date.parse(order.opensAt);
		if (opens >= now) {
			continue;
		}
		const due = Date.parse(order.dueAt);
		let share = 1;
		if (order.key === missKey) {
			share = 0.7;
		} else if (due > now) {
			share = 0.55;
		}
		const at =
			Math.floor((opens + (Math.min(due, now) - opens) * 0.6) / COMMUNITY_HOUR_MS) *
			COMMUNITY_HOUR_MS;
		const tally = tallies.find((entry) => Date.parse(entry.at) === at);
		if (tally) {
			const counts = tally.counts as Record<string, number>;
			add(
				counts,
				communityCounterKey(order.stat, order.scope),
				Math.floor(order.goal * share * scale)
			);
		}
	}
	return tallies;
}

/** Finds how busy the community must be to leave the boss near `target`. */
function tune(
	goal: CommunityGoalDefinition,
	now: number,
	target: number,
	missKey: string | null,
	votes: CommunityVotes
): number {
	let low = 0;
	let high = 12;
	for (let step = 0; step < 24; step++) {
		const busy = (low + high) / 2;
		const state = computeCommunityGoal(goal, exampleTallies(goal, now, busy, missKey), now, {
			votes,
		});
		const share = state.hp / state.maxHp;
		if (share > target) {
			low = busy;
		} else {
			high = busy;
		}
	}
	return (low + high) / 2;
}

interface Scenario {
	builtFor: number;
	goals: {
		busy: number;
		definition: CommunityGoalDefinition;
		missKey: string | null;
	}[];
}

/** Example votes, per goal id, per week. The example merc's own vote is
 * kept apart and added on top. */
const votes = new Map<string, Record<string, Record<string, number>>>();
const myVotes = new Map<string, string>();

function votesOf(goal: CommunityGoalDefinition): CommunityVotes {
	const base = votes.get(goal.id) ?? {};
	const plan = planCommunityGoal(goal);
	const mine = myVotes.get(goal.id);
	const out: Record<string, Record<string, number>> = {};
	plan.ballots.forEach((ballot, week) => {
		const counts = { ...(base[String(week)] ?? {}) };
		for (const [index, id] of ballot.entries()) {
			counts[id] ??= 140 + ((week * 97 + index * 61) % 180);
		}
		out[String(week)] = counts;
	});
	if (mine) {
		const [week, option] = mine.split(":");
		const counts = out[week ?? ""];
		if (counts && option) {
			counts[option] = (counts[option] ?? 0) + 1;
		}
	}
	return out;
}

let scenario: Scenario | null = null;

function build(now: number): Scenario {
	const hour = Math.floor(now / COMMUNITY_HOUR_MS) * COMMUNITY_HOUR_MS;
	if (mode === "upcoming") {
		const start = hour + 20 * COMMUNITY_HOUR_MS;
		return {
			builtFor: hour,
			goals: [
				{ busy: 0, definition: shifted(SMISSMAS_SEASON_GOAL, start), missKey: null },
				{ busy: 0, definition: shifted(SMISSMAS_WEEKLY_GOALS[0] ?? SMISSMAS_SEASON_GOAL, start), missKey: null },
			],
		};
	}
	// The season: week 3 (index 2), three hours after its earliest order
	// fell due, unfilled.
	const plan = planCommunityGoal(SMISSMAS_SEASON_GOAL);
	const seasonStart = Date.parse(SMISSMAS_SEASON_GOAL.startsAt);
	const [missed] = plan.objectives
		.filter((entry) => entry.week === 2 && entry.kind === "order")
		.sort((a, b) => Date.parse(a.dueAt) - Date.parse(b.dueAt));
	const dueOffset = missed ? Date.parse(missed.dueAt) - seasonStart : 3 * COMMUNITY_WEEK_MS;
	const season = shifted(
		SMISSMAS_SEASON_GOAL,
		hour - dueOffset - 3 * COMMUNITY_HOUR_MS
	);
	const seasonKey = missed?.key ?? null;
	const seasonTarget = mode === "defeated" ? 0 : 0.62;
	// This week's weekly boss: the one for week 3 (or MOCK_WEEKLY), 14 hours in.
	const weeklyBase = SMISSMAS_WEEKLY_GOALS[weeklyIndex] ?? SMISSMAS_SEASON_GOAL;
	const weekly = shifted(weeklyBase, hour - 14 * COMMUNITY_HOUR_MS);
	let seasonBusy = tune(season, hour, seasonTarget, seasonKey, votesOf(season));
	if (mode === "defeated") {
		// Down a day ago: busy enough to finish it before now.
		seasonBusy = tune(season, hour - 24 * COMMUNITY_HOUR_MS, 0, seasonKey, votesOf(season)) * 1.05;
	}
	return {
		builtFor: hour,
		goals: [
			{ busy: seasonBusy, definition: season, missKey: seasonKey },
			{
				busy: tune(weekly, hour, 0.81, null, votesOf(weekly)),
				definition: weekly,
				missKey: null,
			},
		],
	};
}

function current(now: number): Scenario {
	const hour = Math.floor(now / COMMUNITY_HOUR_MS) * COMMUNITY_HOUR_MS;
	if (!scenario || scenario.builtFor !== hour) {
		scenario = build(now);
	}
	return scenario;
}

function entry(
	goal: Scenario["goals"][number],
	now: number,
	signedIn: boolean
) {
	const { definition } = goal;
	const goalVotes = votesOf(definition);
	const tallies = exampleTallies(definition, now, goal.busy, goal.missKey);
	const state: CommunityGoalState = computeCommunityGoal(definition, tallies, now, {
		votes: goalVotes,
	});
	const top = EXAMPLE_NAMES.map((displayName, index) => ({
		damage: Math.round(state.damageDealt * (0.034 - index * 0.0031)),
		displayName,
		rank: index + 1,
	}));
	let me: unknown = null;
	if (signedIn) {
		const mine = communityContribution(
			definition,
			state,
			exampleTallies(definition, now, goal.busy, null, MY_SHARE),
			goalVotes
		);
		const vote = myVotes.get(definition.id);
		const [week, option] = vote?.split(":") ?? [];
		me = {
			bySource: mine.bySource,
			damage: Math.round(mine.damage),
			rank: 14,
			vote: week === String(state.week) ? (option ?? null) : null,
		};
	}
	return {
		contributors: 412,
		definition,
		me,
		state,
		top,
	};
}

/** Answers a community goals request, or null when the path is another one. */
export async function handleMockCommunityGoals(
	request: Request,
	signedIn: boolean
): Promise<MockAnswer | null> {
	const { pathname } = new URL(request.url);
	const now = Date.now();
	if (pathname === "/api/renown/admin/community-goals") {
		if (mode === "closed") {
			return refuse("Not in the mock API", 404);
		}
		if (!signedIn) {
			return refuse("Authentication required", 401);
		}
		const list = (
			request.method === "PUT" ? ((await readJsonBody(request)).goals ?? []) : DEFAULT_COMMUNITY_GOALS
		) as CommunityGoalDefinition[];
		const problems = Object.fromEntries(
			list.map((goal) => [goal.id, validateCommunityGoal(goal)])
		);
		const bad = Object.values(problems).some((lines) => lines.length > 0);
		return {
			body: { goals: list, problems },
			status: request.method === "PUT" && bad ? 422 : 200,
		};
	}
	if (!pathname.startsWith("/api/renown/community-goals")) {
		return null;
	}
	if (mode === "closed") {
		return refuse("Not in the mock API", 404);
	}
	const live = current(now);
	const vote = pathname.match(/^\/api\/renown\/community-goals\/([^/]+)\/vote$/);
	if (vote && request.method === "POST") {
		if (!signedIn) {
			return refuse("Authentication required", 401);
		}
		const goal = live.goals.find((item) => item.definition.id === decodeURIComponent(vote[1] ?? ""));
		if (!goal) {
			return refuse("No such community goal", 404);
		}
		const state = computeCommunityGoal(goal.definition, [], now, {
			votes: votesOf(goal.definition),
		});
		const { optionId } = await readJsonBody(request);
		if (!state.ballot?.open) {
			return refuse("Voting is closed", 409);
		}
		if (
			typeof optionId !== "string" ||
			!state.ballot.options.some((option) => option.id === optionId)
		) {
			return refuse("Not on this week's ballot", 400);
		}
		myVotes.set(goal.definition.id, `${state.week}:${optionId}`);
		return ok(entry(goal, now, signedIn));
	}
	if (pathname === "/api/renown/community-goals" && request.method === "GET") {
		return ok({
			generatedAt: new Date(now).toISOString(),
			goals: live.goals.map((goal) => entry(goal, now, signedIn)),
		});
	}
	return refuse("Not in the mock API", 404);
}
