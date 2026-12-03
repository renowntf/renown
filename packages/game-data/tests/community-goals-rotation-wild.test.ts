// Rotation: every boss has wild mechanics of its own. Helpers are in
// community-goals-rotation-fixtures.ts.

import { describe, expect, test } from "bun:test";
import {
	COMMUNITY_HOUR_MS,
	ROTATION_SEASON_CLEARS,
	computeCommunityGoal,
	rotationWeeklyGoal,
	validateCommunityGoal,
} from "../src/index";
import {
	KNOWN,
	WILD_PARTS,
	atPace,
	everySeasonBoss,
	everyWeeklyBoss,
	wildPartsOf,
} from "./community-goals-rotation-fixtures";

describe("Rotation: every boss has wild mechanics of its own", () => {
	const weekly = everyWeeklyBoss();
	const season = everySeasonBoss();

	test("the roster is all there", () => {
		expect(weekly.size).toBe(12);
		expect(season.size).toBe(7);
	});

	test("a weekly boss has one or two, a season boss several across its phases", () => {
		const kits = new Set<string>();
		for (const goal of weekly.values()) {
			const parts = wildPartsOf(goal);
			expect(parts.length).toBeGreaterThanOrEqual(1);
			expect(parts.length).toBeLessThanOrEqual(2);
			kits.add(parts.join("+"));
		}
		// Weeks play differently: few bosses share a kit.
		expect(kits.size).toBeGreaterThanOrEqual(9);
		for (const goal of season.values()) {
			expect(wildPartsOf(goal).length).toBeGreaterThanOrEqual(5);
			// Its Medic Corps comes in a later phase, not with the fight.
			expect(goal.phases.findIndex((phase) => phase.escort)).toBeGreaterThan(0);
		}
	});

	test("all eight mechanics turn up, on the weekly bosses alone too", () => {
		const all = new Set<string>();
		const weeklyOnly = new Set<string>();
		for (const goal of weekly.values()) {
			for (const part of wildPartsOf(goal)) {
				all.add(part);
				weeklyOnly.add(part);
			}
		}
		for (const goal of season.values()) {
			for (const part of wildPartsOf(goal)) {
				all.add(part);
			}
		}
		expect([...all].sort()).toEqual([...WILD_PARTS]);
		expect([...weeklyOnly].sort()).toEqual([...WILD_PARTS]);
	});

	test("every boss passes the Admin checks", () => {
		for (const goal of [...weekly.values(), ...season.values()]) {
			expect(validateCommunityGoal(goal, KNOWN)).toEqual([]);
		}
		// A week an Admin goal cuts short too.
		for (const goal of weekly.values()) {
			const short = rotationWeeklyGoal(goal.startsAt, {
				endsAt: Date.parse(goal.startsAt) + 2 * 24 * COMMUNITY_HOUR_MS,
			});
			expect(validateCommunityGoal(short, KNOWN)).toEqual([]);
		}
	});

	test("a quarter over the budgeted pace every boss goes down, and 70% of it does not", () => {
		for (const goal of weekly.values()) {
			const end = Date.parse(goal.endsAt);
			const won = computeCommunityGoal(goal, atPace(goal, 125), end);
			expect([goal.boss.name, won.status]).toEqual([
				goal.boss.name,
				"defeated",
			]);
			const lost = computeCommunityGoal(goal, atPace(goal, 70), end);
			expect([goal.boss.name, lost.status]).toEqual([
				goal.boss.name,
				"escaped",
			]);
		}
		for (const goal of season.values()) {
			const end = Date.parse(goal.endsAt);
			const days = (end - Date.parse(goal.startsAt)) / (24 * COMMUNITY_HOUR_MS);
			const budget = (ROTATION_SEASON_CLEARS * days) / 30;
			const won = computeCommunityGoal(
				goal,
				atPace(goal, Math.round(budget * 1.25)),
				end
			);
			expect([goal.boss.name, won.status]).toEqual([
				goal.boss.name,
				"defeated",
			]);
			const lost = computeCommunityGoal(
				goal,
				atPace(goal, Math.round(budget * 0.7)),
				end
			);
			expect([goal.boss.name, lost.status]).toEqual([
				goal.boss.name,
				"escaped",
			]);
		}
	});

	test("every number is a share of the boss, so a short week has a small kit", () => {
		for (const goal of weekly.values()) {
			const short = rotationWeeklyGoal(goal.startsAt, {
				endsAt: Date.parse(goal.startsAt) + 2 * 24 * COMMUNITY_HOUR_MS,
			});
			expect(short.maxHp).toBeLessThan(goal.maxHp);
			for (const g of [goal, short]) {
				const escort = g.phases.find((phase) => phase.escort)?.escort;
				if (escort) {
					expect(escort.hp).toBe(Math.round(g.maxHp * 0.03));
					expect(escort.bonus).toBeGreaterThan(escort.hp);
				}
				for (const part of g.components?.pool ?? []) {
					expect(part.bonus).toBe(Math.round(g.maxHp * 0.015));
				}
				if (g.counterattack) {
					expect(g.counterattack.heal).toBe(Math.round(g.maxHp * 0.02));
				}
				if (g.secondWind) {
					// The half-way order pulls its plug.
					expect(g.secondWind.orderId).toBe("half-way");
				}
			}
		}
	});

	test("each cue a boss can raise has a line in TF2's voice", () => {
		const cues: Record<string, readonly string[]> = {
			classResistance: [],
			components: ["component-broken"],
			counterattack: ["counterattack"],
			critHours: ["crit-hours"],
			escort: ["escort", "escort-down"],
			killstreak: ["killstreak", "killstreak-ended"],
			secondWind: ["second-wind", "second-wind-stopped"],
			uber: ["uber", "uber-faded", "uber-popped"],
		};
		for (const goal of [...weekly.values(), ...season.values()]) {
			for (const part of wildPartsOf(goal)) {
				for (const cue of cues[part] ?? []) {
					const lines =
						goal.voice?.[cue as keyof NonNullable<typeof goal.voice>] ?? [];
					expect([goal.boss.name, cue, lines.length > 0]).toEqual([
						goal.boss.name,
						cue,
						true,
					]);
					for (const line of lines) {
						expect(["The Administrator", "Gray Mann"]).toContain(line.by);
						expect(line.line).not.toMatch(/[–—]/);
					}
				}
			}
			expect(JSON.stringify(goal)).not.toMatch(/[–—]/);
		}
	});
});
