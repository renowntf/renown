import { describe, expect, test } from "bun:test";
import {
	communityCritAt,
	communityDamage,
	communityStreakBonus,
	computeCommunityGoal,
	planCommunityGoal,
} from "../src/index";
import {
	END,
	H,
	START,
	bare,
	hours,
	iso,
	kinds,
	laterWindow,
	tally,
	tallyAt,
} from "./community-goals-wild-fixtures";

// The wild mechanics: killstreak, Crit Hours, ÜberCharge, the healer escort,
// Second Wind, the idle counterattack, exposed components and the resistant
// class. Same small boss as community-goals.test.ts, so every sum is easy.

describe("killstreak", () => {
	const rule = { max: 0.3, min: 10, stat: "robotsKilled" as const, step: 0.1 };

	test("each qualifying hour adds a step to the next, up to max", () => {
		const goal = bare({ killstreak: rule });
		const tallies = [1, 2, 3, 4, 5, 6].map((h) =>
			tally(h, { robotsKilled: 100 })
		);
		const state = computeCommunityGoal(goal, tallies, hours(6));
		// 100, then +10%, +20%, +30% and +30% twice more (capped).
		expect(state.hp).toBe(10_000 - (100 + 110 + 120 + 130 + 130 + 130));
		expect(state.bySource.killstreak).toEqual({ count: 5, damage: 120 });
		expect(state.killstreak).toMatchObject({
			best: 6,
			current: 6,
			hourGoal: 10,
			multiplier: 1.3,
			name: "Killstreak",
			stat: "robotsKilled",
		});
		// The bonus only changes as it climbs, not once it is capped.
		expect(state.killstreak?.history).toEqual([
			{ at: hours(1), bonus: 0.1 },
			{ at: hours(2), bonus: 0.2 },
			{ at: hours(3), bonus: 0.3 },
		]);
		// Called out every 5 hours by default.
		const called = state.events.filter((event) => event.kind === "killstreak");
		expect(called).toEqual([
			{
				amount: 0,
				at: hours(5),
				hp: 10_000 - 590,
				kind: "killstreak",
				streak: 5,
			},
		]);
	});

	test("a short hour ends it, with announceEvery feed events", () => {
		const goal = bare({ killstreak: { ...rule, announceEvery: 2, max: 0.5 } });
		const state = computeCommunityGoal(
			goal,
			[
				tally(1, { robotsKilled: 100 }),
				tally(2, { robotsKilled: 100 }),
				tally(3, { robotsKilled: 100 }),
				// Short of the 10 it needs: it still gets the bonus it earned (+30%,
				// 5 + 1.5 rounded), then the streak is over.
				tally(4, { robotsKilled: 5 }),
				tally(5, { robotsKilled: 100 }),
			],
			hours(5)
		);
		expect(state.hp).toBe(10_000 - (100 + 110 + 120 + 7 + 100));
		const streaks = state.events
			.filter(
				(event) =>
					event.kind === "killstreak" || event.kind === "killstreak-ended"
			)
			.reverse();
		expect(
			streaks.map((event) => [event.kind, event.at, event.streak])
		).toEqual([
			["killstreak", hours(2), 2],
			["killstreak-ended", hours(4), 3],
		]);
		// The last hour starts a new streak.
		expect(state.killstreak?.current).toBe(1);
		expect(state.killstreak?.best).toBe(3);
		expect(state.killstreak?.history.at(-2)).toEqual({
			at: hours(4),
			bonus: 0,
		});
	});

	test("an hour with no play at all ends it too", () => {
		const goal = bare({ killstreak: { ...rule, announceEvery: 3 } });
		const state = computeCommunityGoal(
			goal,
			[
				tally(1, { robotsKilled: 100 }),
				tally(2, { robotsKilled: 100 }),
				tally(3, { robotsKilled: 100 }),
				tally(5, { robotsKilled: 100 }),
			],
			hours(5)
		);
		expect(state.hp).toBe(10_000 - (100 + 110 + 120 + 100));
		const ended = state.events.find(
			(event) => event.kind === "killstreak-ended"
		);
		expect(ended).toMatchObject({ at: hours(4), streak: 3 });
	});

	test("a streak too short to call out ends quietly", () => {
		const goal = bare({ killstreak: rule });
		const state = computeCommunityGoal(
			goal,
			[tally(1, { robotsKilled: 100 }), tally(2, { robotsKilled: 100 })],
			hours(10)
		);
		expect(state.killstreak?.current).toBe(0);
		expect(state.killstreak?.multiplier).toBe(1);
		expect(kinds(state.events)).not.toContain("killstreak-ended");
	});

	test("counted in damage, it counts damage before the streak itself", () => {
		const goal = bare({
			killstreak: { max: 0.5, min: 50, stat: "damage", step: 0.1 },
		});
		const state = computeCommunityGoal(
			goal,
			[
				tally(1, { robotsKilled: 60 }),
				// 46 damage plus 5 from the streak is 51, but only the 46 counts.
				tally(2, { robotsKilled: 46 }),
				tally(3, { robotsKilled: 60 }),
			],
			hours(3)
		);
		expect(state.hp).toBe(10_000 - (60 + 51 + 60));
		expect(state.killstreak?.best).toBe(1);
		expect(state.killstreak?.stat).toBe("damage");
	});

	test("the bonus has no float dust", () => {
		const goal = bare({
			killstreak: { max: 1, min: 1, stat: "robotsKilled", step: 0.05 },
		});
		expect(communityStreakBonus(goal, 3)).toBe(0.15);
		expect(communityStreakBonus(goal, 0)).toBe(0);
		expect(communityStreakBonus(bare(), 5)).toBe(0);
	});
});

describe("Crit Hours", () => {
	const crit = { hours: 2, multiplier: 2, perWeek: 3 };

	test("the seed sets windows that never touch, the same every time", () => {
		const goal = bare({ critHours: crit });
		const plan = planCommunityGoal(goal);
		expect(plan.critWindows).toHaveLength(3);
		for (const [index, window] of plan.critWindows.entries()) {
			const start = Date.parse(window.startsAt);
			const end = Date.parse(window.endsAt);
			expect(end - start).toBe(2 * H);
			expect(start).toBeGreaterThanOrEqual(START);
			expect(end).toBeLessThanOrEqual(END);
			expect(window.week).toBe(0);
			const next = plan.critWindows[index + 1];
			if (next) {
				expect(Date.parse(next.startsAt)).toBeGreaterThanOrEqual(end + H);
			}
		}
		// A new object with the same seed draws the same; another seed does not.
		expect(planCommunityGoal(bare({ critHours: crit })).critWindows).toEqual(
			plan.critWindows
		);
		expect(
			planCommunityGoal(bare({ critHours: crit, seed: "other" })).critWindows
		).not.toEqual(plan.critWindows);
	});

	test("a crowded week still never has two windows touching", () => {
		const goal = bare({ critHours: { hours: 3, multiplier: 2, perWeek: 30 } });
		const windows = planCommunityGoal(goal).critWindows.map((window) => ({
			end: Date.parse(window.endsAt),
			start: Date.parse(window.startsAt),
		}));
		expect(windows.length).toBeGreaterThan(5);
		expect(windows.length).toBeLessThanOrEqual(30);
		for (const a of windows) {
			for (const b of windows) {
				if (a !== b) {
					expect(a.end + H <= b.start || b.end + H <= a.start).toBe(true);
				}
			}
		}
	});

	test("every hit inside a window lands double, and only inside", () => {
		const goal = bare({ critHours: crit });
		const window = laterWindow(planCommunityGoal(goal).critWindows);
		const tallies = [
			// Counts in the hour before the window opens.
			tallyAt(window.start, { robotsKilled: 100 }),
			tallyAt(window.start + H, { robotsKilled: 100 }),
			tallyAt(window.start + 2 * H, { robotsKilled: 100 }),
			tallyAt(window.start + 3 * H, { robotsKilled: 100 }),
		];
		const state = computeCommunityGoal(goal, tallies, window.start + 3 * H);
		expect(state.hp).toBe(10_000 - (100 + 200 + 200 + 100));
		expect(state.bySource["crit-hour"]).toEqual({ count: 2, damage: 200 });
		expect(communityCritAt(goal, window.start)).toBe(1);
		expect(communityCritAt(goal, window.start + H)).toBe(2);
		expect(communityCritAt(goal, window.end)).toBe(2);
		expect(communityCritAt(goal, window.end + H)).toBe(1);
		expect(communityCritAt(bare(), window.start + H)).toBe(1);
		const opened = state.events.find(
			(event) => event.kind === "crit-hours" && event.at === iso(window.start)
		);
		expect(opened?.until).toBe(iso(window.end));
	});

	test("the page shows the window running now", () => {
		const goal = bare({ critHours: crit });
		const window = laterWindow(planCommunityGoal(goal).critWindows);
		const during = computeCommunityGoal(goal, [], window.start + H);
		expect(during.critHours?.active).toEqual({
			endsAt: iso(window.end),
			startsAt: iso(window.start),
		});
		expect(during.critHours?.multiplier).toBe(2);
		expect(during.critHours?.name).toBe("Crit Hours");
		expect(
			computeCommunityGoal(goal, [], window.end).critHours?.active
		).toBeNull();
	});

	test("announced, every window shows in advance; else each once it starts", () => {
		const plan = planCommunityGoal(bare({ critHours: crit }));
		const early = START + 1;
		const started = plan.critWindows.filter(
			(window) => Date.parse(window.startsAt) <= early
		).length;
		const hidden = computeCommunityGoal(bare({ critHours: crit }), [], early);
		expect(hidden.critHours?.windows).toHaveLength(started);
		expect(started).toBeLessThan(3);
		const shown = computeCommunityGoal(
			bare({ critHours: { ...crit, announced: true } }),
			[],
			early
		);
		expect(shown.critHours?.windows).toHaveLength(3);
		expect(
			computeCommunityGoal(bare({ critHours: crit }), [], END - 1).critHours
				?.windows
		).toHaveLength(3);
	});

	test("the streak builds on the crit: base, then crit, then streak", () => {
		const hit = communityDamage(
			bare({ critHours: crit }),
			{ robotsKilled: 100 },
			{ crit: 2, phase: 0, streak: 0.1, week: 0 }
		);
		expect(hit.base).toBe(100);
		expect(hit.total).toBe(220);
		expect(hit.hits.map((entry) => [entry.sourceId, entry.damage])).toEqual([
			["robots", 100],
			["crit-hour", 100],
			["killstreak", 20],
		]);
	});
});
