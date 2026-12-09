import { describe, expect, test } from "bun:test";
import {
	BOSS_HEALTH,
	COMMUNITY_HOUR_MS,
	COMMUNITY_WEEK_MS,
	COSMETIC_CATALOG,
	type CommunityGoalDefinition,
	type CommunityTally,
	DEFAULT_COMMUNITY_GOALS,
	MVM_ROBOTS,
	ROTATION_BOSS_ROBOT_IDS,
	ROTATION_DAMAGE_PER_CLEAR,
	ROTATION_WEEKLY_CLEARS,
	communityGoalsBetween,
	communityGoalsFor,
	communitySeasonWindowAt,
	communityWeekWindowAt,
	computeCommunityGoal,
	kindOn,
	planCommunityGoal,
	rotationSeasonGoal,
	rotationWeeklyFeatured,
	rotationWeeklyGoal,
	validateCommunityGoal,
} from "../src/index";
import {
	HOURS_2027,
	KNOWN,
	YEAR_2027,
	covers,
	featuredOf,
} from "./community-goals-rotation-fixtures";

describe("Rotation: a season and a weekly boss, always", () => {
	test("every moment of 2027 has a running season goal and weekly goal", () => {
		for (let hour = 0; hour < HOURS_2027; hour += 5) {
			const at = YEAR_2027 + hour * COMMUNITY_HOUR_MS;
			const { season, weekly } = communityGoalsFor(DEFAULT_COMMUNITY_GOALS, at);
			expect(season.cadence).toBe("season");
			expect(weekly.cadence).toBe("weekly");
			expect(covers(season, at)).toBe(true);
			expect(covers(weekly, at)).toBe(true);
		}
	});

	test("the same moment always builds the same goals", () => {
		for (const at of ["2027-03-09T10:00:00.000Z", "2027-08-20T23:59:59.000Z"]) {
			const first = communityGoalsFor(DEFAULT_COMMUNITY_GOALS, at);
			const again = communityGoalsFor(DEFAULT_COMMUNITY_GOALS, at);
			expect(JSON.stringify(again)).toBe(JSON.stringify(first));
			// Any moment of the same week builds the same week.
			const later = communityGoalsFor(
				DEFAULT_COMMUNITY_GOALS,
				Date.parse(first.weekly.endsAt) - 1
			);
			expect(JSON.stringify(later.weekly)).toBe(JSON.stringify(first.weekly));
		}
	});

	test("weeks run Tuesday to Tuesday, seasons by the calendar month", () => {
		const { season, weekly } = communityGoalsFor(
			DEFAULT_COMMUNITY_GOALS,
			"2027-03-11T12:00:00.000Z"
		);
		expect(weekly.startsAt).toBe("2027-03-09T00:00:00.000Z");
		expect(weekly.endsAt).toBe("2027-03-16T00:00:00.000Z");
		expect(new Date(weekly.startsAt).getUTCDay()).toBe(2);
		expect(weekly.id).toBe("rotation-week-2027-03-09");
		expect(season.startsAt).toBe("2027-03-01T00:00:00.000Z");
		expect(season.endsAt).toBe("2027-04-01T00:00:00.000Z");
		// Numbered from 0 in August 2026, so March 2027 is number 7: the id
		// keeps it, the name is the month and never a season number.
		expect(season.id).toBe("rotation-season-7");
		expect(season.name).toBe("March 2027");
	});

	test("a season from the schedule replaces the calendar month", () => {
		const { season } = communityGoalsFor(
			DEFAULT_COMMUNITY_GOALS,
			"2027-03-20T00:00:00.000Z",
			{
				season: () => ({
					endsAt: "2027-04-15T00:00:00.000Z",
					label: "Season 9 · Spring",
					number: 9,
					startsAt: "2027-03-15T00:00:00.000Z",
				}),
			}
		);
		expect(season.id).toBe("rotation-season-9");
		expect(season.name).toBe("Season 9 · Spring");
		expect(season.startsAt).toBe("2027-03-15T00:00:00.000Z");
		expect(season.endsAt).toBe("2027-04-15T00:00:00.000Z");
	});
});

describe("Rotation: Smissmas and Admin goals come first", () => {
	test("Smissmas still wins in December 2026", () => {
		const { season, weekly } = communityGoalsFor(
			DEFAULT_COMMUNITY_GOALS,
			"2026-12-10T12:00:00.000Z"
		);
		expect(season.id).toBe("smissmas-2026-saint-nickel");
		expect(weekly.id).toBe("smissmas-2026-week-2");
	});

	test("the season boss after Smissmas starts when Saint Nickel ends", () => {
		const { season, weekly } = communityGoalsFor(
			DEFAULT_COMMUNITY_GOALS,
			"2027-01-07T00:00:00.000Z"
		);
		expect(season.startsAt).toBe("2027-01-05T00:00:00.000Z");
		expect(season.endsAt).toBe("2027-02-01T00:00:00.000Z");
		expect(season.id).toBe("rotation-season-5-from-2027-01-05T00");
		expect(weekly.id).toBe("rotation-week-2027-01-05");
		// Before Smissmas, November is the rotation's.
		const november = communityGoalsFor(
			DEFAULT_COMMUNITY_GOALS,
			"2026-11-30T12:00:00.000Z"
		);
		expect(november.season.id).toBe("rotation-season-3");
		expect(november.season.endsAt).toBe("2026-12-01T00:00:00.000Z");
		expect(november.weekly.id).toBe("rotation-week-2026-11-24");
	});

	test("an Admin goal cuts the rotation's week short around it", () => {
		const admin: CommunityGoalDefinition = {
			...rotationWeeklyGoal("2027-05-04T00:00:00.000Z"),
			endsAt: "2027-05-09T00:00:00.000Z",
			id: "admin-weekly",
			startsAt: "2027-05-06T00:00:00.000Z",
		};
		const goals = [...DEFAULT_COMMUNITY_GOALS, admin];
		const before = communityGoalsFor(goals, "2027-05-05T00:00:00.000Z").weekly;
		expect(before.id).toBe("rotation-week-2027-05-04");
		expect(before.endsAt).toBe("2027-05-06T00:00:00.000Z");
		expect(communityGoalsFor(goals, "2027-05-07T00:00:00.000Z").weekly.id).toBe(
			"admin-weekly"
		);
		const after = communityGoalsFor(goals, "2027-05-10T00:00:00.000Z").weekly;
		expect(after.id).toBe("rotation-week-2027-05-04-from-2027-05-09T00");
		expect(after.startsAt).toBe("2027-05-09T00:00:00.000Z");
		expect(after.endsAt).toBe("2027-05-11T00:00:00.000Z");
		// A shorter week has a smaller boss.
		expect(after.maxHp).toBeLessThan(before.maxHp * 2);
	});

	test("goals between two moments list the listed and the built ones", () => {
		const ids = communityGoalsBetween(
			DEFAULT_COMMUNITY_GOALS,
			"2026-11-20T00:00:00.000Z",
			"2027-01-12T00:00:00.000Z"
		).map((goal) => goal.id);
		expect(ids).toContain("rotation-week-2026-11-17");
		expect(ids).toContain("rotation-week-2026-11-24");
		expect(ids).toContain("rotation-season-3");
		expect(ids).toContain("smissmas-2026-saint-nickel");
		expect(ids).toContain("smissmas-2026-week-5");
		expect(ids).toContain("rotation-week-2027-01-05");
		expect(ids).toContain("rotation-season-5-from-2027-01-05T00");
		expect(ids).not.toContain("rotation-season-4");
		expect(new Set(ids).size).toBe(ids.length);
	});
});

describe("Rotation: missions, bosses and rewards", () => {
	test("featured missions change every week and never repeat the week before", () => {
		let last: readonly string[] = [];
		const seen = new Set<string>();
		for (let week = 0; week < 60; week++) {
			const at = YEAR_2027 + week * COMMUNITY_WEEK_MS;
			const goal = rotationWeeklyGoal(at);
			const featured = featuredOf(goal);
			expect(featured).toHaveLength(3);
			for (const id of featured) {
				expect(last).not.toContain(id);
				seen.add(id);
			}
			// The plan features exactly this week's three.
			expect(
				[...(planCommunityGoal(goal).featured.featured?.[0] ?? [])].sort()
			).toEqual([...featured].sort());
			last = featured;
		}
		// Over a year the whole stock list comes round.
		expect(seen.size).toBeGreaterThan(15);
		const stock = new Set(KNOWN.missionIds);
		for (const id of seen) {
			expect(stock.has(id)).toBe(true);
		}
	});

	test("only enabled missions are featured, while enough are on", () => {
		const enabled = [
			"mvm_decoy_intermediate",
			"mvm_coaltown_intermediate",
			"mvm_mannworks_intermediate",
			"mvm_decoy_advanced",
			"mvm_coaltown_advanced",
			"mvm_mannworks_advanced",
			"mvm_bigrock_advanced1",
		];
		for (let week = 0; week < 10; week++) {
			for (const id of rotationWeeklyFeatured(week, enabled)) {
				expect(enabled).toContain(id);
			}
		}
		// Too few on: the whole stock list.
		expect(rotationWeeklyFeatured(3, ["mvm_decoy_advanced"])).toHaveLength(3);
	});

	test("bosses are giants, named bosses or the Tank of the roster, never twice in a row", () => {
		const kinds = new Map(MVM_ROBOTS.map((robot) => [robot.id, robot.kind]));
		for (const id of ROTATION_BOSS_ROBOT_IDS) {
			expect(["boss", "giant", "tank"]).toContain(kinds.get(id) ?? "missing");
		}
		let last = "";
		for (let week = 0; week < 52; week++) {
			const goal = rotationWeeklyGoal(YEAR_2027 + week * COMMUNITY_WEEK_MS);
			expect(goal.boss.robotId).not.toBe(last);
			last = goal.boss.robotId;
		}
		last = "";
		for (let number = 0; number < 24; number++) {
			const window = communitySeasonWindowAt(Date.UTC(2026, 7 + number, 10));
			expect(window.number).toBe(number);
			const goal = rotationSeasonGoal(window);
			// A season boss has a boss spawn on at least one mission: as its
			// usual spawn there (kindOn), or one Chief-like spawn with a boss's
			// health among giants of its name. It can be a giant elsewhere.
			const robot = MVM_ROBOTS.find((entry) => entry.id === goal.boss.robotId);
			expect(
				robot?.missions.some(
					(sighting) =>
						kindOn(robot, sighting) === "boss" ||
						(sighting.maxHealth ?? 0) >= BOSS_HEALTH
				)
			).toBe(true);
			expect(goal.boss.robotId).not.toBe(last);
			last = goal.boss.robotId;
		}
	});

	test("every built goal passes the Admin checks", () => {
		for (let week = -2; week < 60; week++) {
			const at = YEAR_2027 + week * COMMUNITY_WEEK_MS + 3 * COMMUNITY_HOUR_MS;
			const { season, weekly } = communityGoalsFor(DEFAULT_COMMUNITY_GOALS, at);
			expect(validateCommunityGoal(weekly, KNOWN)).toEqual([]);
			expect(validateCommunityGoal(season, KNOWN)).toEqual([]);
		}
	});

	test("rewards are earned only: XP, titles, banners, nameplates, trophies", () => {
		const catalog = new Map(COSMETIC_CATALOG.map((item) => [item.id, item]));
		const goals = [
			...DEFAULT_COMMUNITY_GOALS,
			rotationWeeklyGoal(YEAR_2027),
			rotationSeasonGoal(communitySeasonWindowAt(YEAR_2027)),
		];
		for (const goal of goals) {
			for (const reward of goal.rewards) {
				expect(["banner", "nameplate", "title", "trophy", "xp"]).toContain(
					reward.kind
				);
				if (
					reward.kind === "title" ||
					reward.kind === "banner" ||
					reward.kind === "nameplate"
				) {
					// Each is a Locker item the API grants, never one for sale.
					const item = catalog.get(reward.itemId ?? "");
					expect(item?.kind).toBe(reward.kind);
					expect(item?.source).toMatchObject({
						kind: "earned",
						rule: { itemId: reward.itemId, type: "rewardGrant" },
					});
				}
			}
		}
	});

	test("the weekly boss is sized for about a hundred mission clears", () => {
		const goal = rotationWeeklyGoal("2027-02-02T00:00:00.000Z");
		expect(goal.maxHp).toBe(ROTATION_WEEKLY_CLEARS * ROTATION_DAMAGE_PER_CLEAR);
		const start = Date.parse(goal.startsAt);
		/** `clears` clears spread over the week, each with what comes with it. */
		const week = (clears: number): CommunityTally[] =>
			Array.from({ length: clears }, (_, index) => ({
				at: new Date(
					start + Math.ceil(((index + 1) * 160) / clears) * COMMUNITY_HOUR_MS
				).toISOString(),
				counts: {
					bombResets: 3,
					creditsCollected: 3000,
					giantsKilled: 6,
					missionsCompleted: 1,
					revives: 2,
					robotsKilled: 80,
					sentryBustersDestroyed: 1,
					tanksDestroyed: 1,
					wavesCleared: 7,
				},
			}));
		const end = Date.parse(goal.endsAt);
		expect(computeCommunityGoal(goal, week(125), end).status).toBe("defeated");
		expect(computeCommunityGoal(goal, week(70), end).status).toBe("escaped");
	});

	test("week windows are counted from the first rotation week", () => {
		expect(communityWeekWindowAt("2026-08-04T00:00:00.000Z").index).toBe(0);
		expect(communityWeekWindowAt("2026-08-11T05:00:00.000Z").index).toBe(1);
		expect(communityWeekWindowAt("2026-08-10T23:59:59.999Z").index).toBe(0);
	});
});

describe("Rotation: missed orders cost the community", () => {
	test("a missed order repairs the boss, more once it is cornered", () => {
		const goal = rotationWeeklyGoal("2027-02-02T00:00:00.000Z");
		const start = Date.parse(goal.startsAt);
		// One big first hour takes it under half health, then nobody plays.
		const tallies: CommunityTally[] = [
			{
				at: new Date(start + COMMUNITY_HOUR_MS).toISOString(),
				counts: { missionsCompleted: 60 },
			},
		];
		const state = computeCommunityGoal(goal, tallies, Date.parse(goal.endsAt));
		const missed = state.events.filter(
			(event) => event.kind === "objective-missed"
		);
		expect(missed.length).toBeGreaterThan(0);
		const featured = missed.find((event) =>
			event.objectiveKey?.startsWith("featured-clears:")
		);
		// A missed featured order repairs 6% of its health.
		expect(featured?.amount).toBe(Math.round(goal.maxHp * 0.06));
		// Once cornered, a missed order repairs half again as much.
		expect(goal.phases[1]?.penaltyMultiplier).toBe(1.5);
		expect(goal.penaltyName).toBe("Emergency repairs");
	});

	test("sabotage left unstopped repairs the boss too", () => {
		for (const goal of [
			rotationWeeklyGoal("2027-02-02T00:00:00.000Z"),
			rotationSeasonGoal(communitySeasonWindowAt("2027-02-10T00:00:00.000Z")),
		]) {
			for (const bulletin of goal.sabotage?.pool ?? []) {
				expect(bulletin.healOnMiss).toBeGreaterThan(0);
			}
		}
	});
});

// ---------- The wild mechanics on the roster ----------
