import { describe, expect, test } from "bun:test";
import { DEFAULT_ADMIN_CONFIG, rotationWeeklyGoal } from "@renown/game-data";

import {
	EMAIL_ONLY,
	type Entry,
	goals,
	merc,
	other,
	seedHour,
	sync,
	TUESDAY,
	vote,
	weeklyOf,
} from "./community-goals-fixtures";
import {
	database,
	db,
	forgetCommunitySettling,
	HOUR,
	setClock,
	setSession,
	settleCommunityGoal,
	settleCommunityGoals,
	useCommunityGoalRoutes,
	WEDNESDAY,
} from "./community-goals-routes-harness";
import { siteAccepts } from "./community-goals-site-check";

// Community goals through the API: the weekly vote and the rewards.

useCommunityGoalRoutes(merc, other);

describe("Voting", () => {
	test("guests, accounts without Steam and other sites cannot vote", async () => {
		setClock(TUESDAY);
		expect((await vote("rotation-week-2027-03-09", "overclocked")).status).toBe(
			401
		);
		setSession({ user: EMAIL_ONLY });
		expect((await vote("rotation-week-2027-03-09", "overclocked")).status).toBe(
			409
		);
		setSession({ user: merc });
		expect(
			(
				await vote(
					"rotation-week-2027-03-09",
					"overclocked",
					"https://example.invalid"
				)
			).status
		).toBe(403);
	});

	test("one vote per merc and week, for one of this week's two options, while open", async () => {
		setClock(TUESDAY);
		setSession({ user: merc });
		const weekly = weeklyOf((await goals()).entries);
		const ballot = weekly.state.ballot;
		expect(ballot?.open).toBe(true);
		const [first, second] = (ballot?.options ?? []).map((option) => option.id);
		if (!(first && second)) {
			throw new Error("no ballot");
		}
		const outside = [
			"overclocked",
			"cut-the-power",
			"mann-co-funding",
			"union-break",
			"double-shift",
		].find((id) => id !== first && id !== second) as string;
		expect((await vote(weekly.definition.id, outside)).status).toBe(400);
		expect((await vote("rotation-week-2027-03-02", first)).status).toBe(404);

		const cast = await vote(weekly.definition.id, first);
		expect(cast.status).toBe(200);
		const answer = (await cast.json()) as Entry;
		expect(siteAccepts(answer)).toBe(true);
		expect(answer.me?.vote).toBe(first);
		expect(answer.state.ballot?.counts[first]).toBe(1);

		// Voting again while it is open changes the vote; it never adds one.
		const changed = (await (
			await vote(weekly.definition.id, second)
		).json()) as Entry;
		expect(changed.me?.vote).toBe(second);
		expect(changed.state.ballot?.counts[first] ?? 0).toBe(0);
		expect(changed.state.ballot?.counts[second]).toBe(1);
		expect(database.documents("renown_community_votes")).toHaveLength(1);

		// Another merc's vote counts as well.
		setSession({ user: other });
		expect((await vote(weekly.definition.id, second)).status).toBe(200);
		setSession({ user: merc });
		expect(weeklyOf((await goals()).entries).state.ballot?.counts[second]).toBe(
			2
		);

		// The vote closes 24 hours into the week.
		setClock(WEDNESDAY);
		expect((await vote(weekly.definition.id, first)).status).toBe(409);
	});
});

describe("Rewards", () => {
	// The week of 16 March 2027; its boss has 180,000 HP.
	const DOWN_AT = Date.parse("2027-03-17T06:00:00.000Z");

	test("a defeated boss pays each merc once: XP through the sync, items to the Locker", async () => {
		setClock(DOWN_AT - HOUR / 2);
		seedHour(DOWN_AT, {
			[merc.steamId]: { missionsCompleted: 150 },
			[other.steamId]: { missionsCompleted: 50 },
		});
		// The hour has not closed long enough: nothing is paid yet.
		expect(weeklyOf((await goals()).entries).state.status).toBe("defeated");
		expect(database.documents("renown_community_rewards")).toHaveLength(0);

		setClock(DOWN_AT + 11 * 60_000);
		forgetCommunitySettling();
		await goals();
		const rows = database.documents("renown_community_rewards");
		expect(rows).toHaveLength(2);
		const mine = rows.find((row) => row.steamId === merc.steamId);
		// 500 + 1,500 (win) + 1,000 (early) + 1,500 (top 10) + 2,000 (Australium).
		expect(mine).toMatchObject({
			damage: 150_000,
			goalId: "rotation-week-2027-03-16",
			items: ["title-clockwork-crusher"],
			rank: 1,
			tier: "australium",
			xp: 6500,
		});
		const grants = () =>
			database
				.documents("renown_xp_grants")
				.filter(
					(grant) =>
						grant.source === "community-goal" && grant.steamId === merc.steamId
				);
		expect(grants()).toHaveLength(7);
		expect(grants().reduce((sum, grant) => sum + Number(grant.xp), 0)).toBe(
			6500
		);
		expect(grants().every((grant) => Number(grant.xp) <= 1000)).toBe(true);
		const locker = database
			.documents("renown_reward_grants")
			.filter((grant) => grant.steamId === merc.steamId);
		expect(locker.map((grant) => grant.itemId)).toEqual([
			"title-clockwork-crusher",
		]);
		expect(
			database.documents("renown_community_settlements").map((row) => row._id)
		).toContain("rotation-week-2027-03-16");

		// Settling again, or two at once, pays nothing more.
		forgetCommunitySettling();
		expect(
			await settleCommunityGoals(db, DEFAULT_ADMIN_CONFIG, new Date())
		).toEqual([]);
		const goal = rotationWeeklyGoal(DOWN_AT);
		await Promise.all([
			settleCommunityGoal(db, goal, new Date()),
			settleCommunityGoal(db, goal, new Date()),
		]);
		expect(database.documents("renown_community_rewards")).toHaveLength(2);
		expect(grants()).toHaveLength(7);
		expect(database.documents("renown_reward_grants")).toHaveLength(2);

		// The next sync pays the XP, each grant once.
		const answer = await sync({ sequence: 1, stats: {} });
		const paid = answer.birthday.grants.filter((grant) =>
			grant.label.startsWith("Community contract")
		);
		expect(paid).toHaveLength(7);
		expect(paid.reduce((sum, grant) => sum + grant.xp, 0)).toBe(6500);
		const again = await sync({ sequence: 2, stats: {} });
		expect(again.birthday.grants).toHaveLength(0);
	});

	test("a boss that got away pays what is earned win or lose", async () => {
		seedHour(Date.parse("2027-03-24T01:00:00.000Z"), {
			[merc.steamId]: { missionsCompleted: 2 },
		});
		// Ten minutes and more after the week of 23 March ends.
		setClock(Date.parse("2027-03-30T00:11:00.000Z"));
		await goals();
		const row = database
			.documents("renown_community_rewards")
			.find((entry) => entry.goalId === "rotation-week-2027-03-23");
		// +500 XP for taking part, and Bronze (+200 XP) for 2,000 damage.
		expect(row).toMatchObject({
			rewards: ["weekly-xp"],
			tier: "bronze",
			xp: 700,
		});
		expect(row?.items).toEqual([]);
	});
});
