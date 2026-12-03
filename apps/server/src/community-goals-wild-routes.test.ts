import { describe, expect, test } from "bun:test";
import {
	type CommunityGoalDefinition,
	planCommunityGoal,
} from "@renown/game-data";

import {
	database,
	db,
	forgetCommunitySettling,
	HOUR,
	setClock,
	settleCommunityGoal,
	useCommunityGoalRoutes,
} from "./community-goals-routes-harness";
import {
	asJson,
	communityGoalListSchema,
	merc,
	other,
	postGoals,
	SECRET_SEED,
	sync,
	useGoals,
	weekly,
	wildGoal,
} from "./community-goals-wild-fixtures";

// The optional mechanics (killstreak, Crit Hours, ÜberCharge, escort,
// Second Wind, counterattack, components, resistant class) through the API:
// Admin's config, the ingest path the game servers use, and the GET.

useCommunityGoalRoutes(merc, other);

describe("Admin's definition", () => {
	test("every new mechanic is accepted and comes back unchanged", async () => {
		const goal = asJson(wildGoal());
		const parsed = communityGoalListSchema.safeParse([goal]);
		expect(
			parsed.success ? [] : parsed.error.issues.map((issue) => issue.message)
		).toEqual([]);
		expect(parsed.data?.[0] as unknown).toEqual(goal);
		// Through Admin's route, and back out of what it saved.
		const saved = await postGoals([goal]);
		expect(saved.status).toBe(202);
		const answer = (await saved.json()) as { communityGoals: unknown[] };
		expect(answer.communityGoals).toEqual([goal]);
		const kept = database
			.documents("renown_game_config")
			.find((row) => row._id === "current");
		expect(asJson(kept?.communityGoals)).toEqual([goal]);
	});

	test("a goal that breaks a rule is refused with the rule's words", async () => {
		const goal = asJson(wildGoal());
		const broken = (change: (copy: CommunityGoalDefinition) => void) => {
			const copy = asJson(goal);
			change(copy);
			return copy;
		};
		const cases: [CommunityGoalDefinition, string][] = [
			[
				broken((copy) => {
					copy.secondWind = {
						below: 0.1,
						healTo: 0.3,
						orderId: "no-such-order",
					};
				}),
				"Community goal wild-week: secondWind: no pinned order no-such-order",
			],
			[
				broken((copy) => {
					copy.uber = {
						...wildGoal().uber,
						class: "civilian",
					} as CommunityGoalDefinition["uber"];
				}),
				"Community goal wild-week: uber: no class civilian",
			],
			[
				broken((copy) => {
					copy.classResistance = { classes: ["pyro", "mann"], multiplier: 0.5 };
				}),
				"Community goal wild-week: classResistance: no class mann",
			],
			[
				broken((copy) => {
					copy.phases = copy.phases.map((phase) =>
						phase.escort
							? { ...phase, escort: { ...phase.escort, sources: ["nothing"] } }
							: phase
					);
				}),
				"Community goal wild-week: phase 1: escort on no source nothing",
			],
		];
		for (const [broken, message] of cases) {
			const parsed = communityGoalListSchema.safeParse([broken]);
			expect(parsed.success).toBe(false);
			expect(parsed.error?.issues.map((issue) => issue.message)).toContain(
				message
			);
			expect((await postGoals([broken])).status).toBe(400);
		}
		// An unknown key is refused, as everywhere else in the shape.
		const stray = { ...goal, uber: { ...wildGoal().uber, colour: "blu" } };
		expect(communityGoalListSchema.safeParse([stray]).success).toBe(false);
		expect(database.documents("renown_game_config")).toHaveLength(0);
	});
});

describe("The fight on the page", () => {
	test("the GET carries the new state fields", async () => {
		useGoals([wildGoal()]);
		const { entry } = await weekly();
		expect(entry.definition.id).toBe("wild-week");
		const { state } = entry;
		expect(state.status).toBe("active");
		expect(state.escort).toMatchObject({
			hp: 5000,
			maxHp: 5000,
			name: "Medic Bot Squad",
			phase: 0,
		});
		expect(state.escortsDown).toEqual({});
		expect(state.killstreak).toMatchObject({
			current: 0,
			hourGoal: 10,
			multiplier: 1,
			stat: "robotsKilled",
		});
		expect(state.counterattack).toMatchObject({
			heal: 1000,
			minDamage: 500,
			name: "Gray Mann strikes back",
		});
		expect(state.secondWind).toMatchObject({
			orderId: "pull-the-plug",
			status: "armed",
		});
		expect(state.critHours).toMatchObject({
			multiplier: 2,
			name: "Crit Hours",
		});
		expect(state.uber).toMatchObject({
			label: "Revive 5 teammates as Medic",
			name: "ÜberCharge",
		});
		expect(["left-arm", "core"]).toContain(state.component?.id ?? "");
		expect(["pyro", "spy"]).toContain(state.resistClass ?? "");
		expect(state.events.some((event) => event.kind === "escort")).toBe(true);
	});

	test("a Medic's revives pop the ÜberCharge; another class's do not", async () => {
		const goal = wildGoal();
		useGoals([goal]);
		const window = planCommunityGoal(goal).uberWindows[0];
		if (!window) {
			throw new Error("no ÜberCharge window");
		}
		setClock(Date.parse(window.startsAt) + HOUR / 2);
		// Revives as Demoman: counted for the community, not for the Medic's pop.
		await sync({
			playerClass: "demoman",
			sequence: 1,
			// Under the components' goals: a broken component lands through it.
			stats: { revives: 6, robotsKilled: 5 },
			steamId: merc.steamId,
		});
		const up = (await weekly()).entry.state;
		expect(up.uber?.active).toMatchObject({ goal: 5, progress: 0 });
		expect(up.events.some((event) => event.kind === "uber-popped")).toBe(false);
		// The Demoman's hits were soaked.
		expect(
			up.events.find((event) => event.kind === "damage")?.blocked ?? 0
		).toBeGreaterThan(0);
		expect(up.hp).toBe(up.maxHp);

		await sync({
			playerClass: "medic",
			sequence: 1,
			serverId: "expeditions-01",
			stats: { revives: 5 },
			steamId: other.steamId,
		});
		expect(
			database
				.documents("renown_community_tallies")
				.some(
					(row) => (row.counts as Record<string, number>)["revives~medic"] === 5
				)
		).toBe(true);
		const popped = (await weekly()).entry.state;
		expect(popped.uber?.active).toBeNull();
		expect(popped.uber?.windows[0]).toMatchObject({ goal: 5, progress: 5 });
		expect(popped.uber?.windows[0]?.poppedAt).not.toBeNull();
		expect(popped.events.some((event) => event.kind === "uber-popped")).toBe(
			true
		);
		// The popping hour lands: the escort takes the robots.
		expect(popped.escort?.hp ?? 5000).toBeLessThan(5000);
	});

	test("unannounced Crit Hours and bulletins stay hidden until they start", async () => {
		const goal = wildGoal();
		useGoals([goal]);
		const plan = planCommunityGoal(goal);
		const first = plan.critWindows.find((window) => window.week === 0);
		const bulletin = plan.objectives.find(
			(objective) => objective.kind === "sabotage"
		);
		if (!(first && bulletin)) {
			throw new Error("no Crit Hour or bulletin");
		}
		const start = Date.parse(goal.startsAt);

		// Just before the first Crit Hour (or at the start, if it opens the week).
		setClock(Math.max(start + HOUR / 2, Date.parse(first.startsAt) - HOUR / 2));
		const { entry, text } = await weekly();
		expect(entry.state.critHours?.windows).toEqual([]);
		expect(entry.state.critHours?.active ?? null).toBeNull();
		expect(
			entry.state.events.some((event) => event.kind === "crit-hours")
		).toBe(false);
		// Neither the seed (the whole plan) nor the bulletin pool goes out.
		expect(entry.definition.seed).not.toBe(SECRET_SEED);
		expect(entry.definition.sabotage).toBeUndefined();
		expect(text).not.toContain(SECRET_SEED);
		expect(planCommunityGoal(entry.definition).critWindows).not.toEqual(
			plan.critWindows
		);

		// Before the bulletin opens, nothing of it shows.
		setClock(Date.parse(bulletin.opensAt) - HOUR / 2);
		forgetCommunitySettling();
		const quiet = await weekly();
		expect(
			quiet.entry.state.objectives.some(
				(objective) => objective.kind === "sabotage"
			)
		).toBe(false);
		expect(quiet.text).not.toContain("Mann Co. cut the power");

		// Once it starts, it shows.
		setClock(Date.parse(first.startsAt) + HOUR / 2);
		const during = (await weekly()).entry.state;
		expect(during.critHours?.active).toEqual({
			endsAt: first.endsAt,
			startsAt: first.startsAt,
		});
		expect(during.critHours?.windows).toContainEqual({
			endsAt: first.endsAt,
			startsAt: first.startsAt,
		});

		// Announced, this week's are listed from the start.
		useGoals([{ ...goal, critHours: { ...goal.critHours!, announced: true } }]);
		forgetCommunitySettling();
		setClock(start + HOUR / 2);
		const listed = (await weekly()).entry.state;
		expect(listed.critHours?.windows).toHaveLength(
			plan.critWindows.filter((window) => window.week === 0).length
		);

		// The bulletin shows once it opens.
		setClock(Date.parse(bulletin.opensAt) + HOUR / 2);
		useGoals([goal]);
		forgetCommunitySettling();
		const opened = (await weekly()).entry.state;
		expect(
			opened.objectives.some((objective) => objective.kind === "sabotage")
		).toBe(true);
	});
});

describe("Rewards", () => {
	test("a goal with the new mechanics pays each merc once", async () => {
		const goal = wildGoal();
		// An hour clear of the ÜberCharges, so the hits land.
		const ubers = planCommunityGoal(goal).uberWindows.map((window) => ({
			end: Date.parse(window.endsAt),
			start: Date.parse(window.startsAt),
		}));
		let hour = Date.parse(goal.startsAt) + HOUR;
		while (
			ubers.some((window) => window.start <= hour - 1 && hour - 1 < window.end)
		) {
			hour += HOUR;
		}
		const tally = {
			missionsCompleted: 1,
			revives: 3,
			"revives~medic": 3,
			robotsKilled: 200,
		};
		database.seed("renown_community_tallies", [
			{ _id: new Date(hour).toISOString(), at: new Date(hour), counts: tally },
		]);
		database.seed("renown_community_merc_tallies", [
			{
				_id: `${merc.steamId}:${new Date(hour).toISOString()}`,
				at: new Date(hour),
				counts: tally,
				steamId: merc.steamId,
			},
		]);
		setClock(Date.parse(goal.endsAt) + 11 * 60_000);
		const now = new Date();
		await Promise.all([
			settleCommunityGoal(db, goal, now),
			settleCommunityGoal(db, goal, now),
		]);
		expect(await settleCommunityGoal(db, goal, now)).toBe(true);
		const rows = database.documents("renown_community_rewards");
		expect(rows).toHaveLength(1);
		expect(rows[0]).toMatchObject({
			goalId: "wild-week",
			rewards: ["weekly-xp"],
			xp: 500,
		});
		const grants = database
			.documents("renown_xp_grants")
			.filter((grant) => grant.source === "community-goal");
		expect(grants).toHaveLength(1);
		expect(grants[0]?.xp).toBe(500);
	});
});
