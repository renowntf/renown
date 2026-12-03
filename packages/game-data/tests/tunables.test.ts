import { describe, expect, test } from "bun:test";

import {
	applyBossPatch,
	bossFightAt,
	bossOverridesProblems,
	bossRotationHooks,
	bountyContractRows,
	bountyXpWith,
	classMasteryXp,
	communityGoalsFor,
	communityWeekWindowAt,
	DEFAULT_COMMUNITY_GOALS,
	DEFAULT_TUNABLES,
	dutyPunchXpWith,
	effectiveTunables,
	listBosses,
	MVM_ROBOT_BOUNTIES,
	PLUGIN_TUNABLE_FIELDS,
	pluginTunables,
	previewBossFight,
	publicTunables,
	ROTATION_DAMAGE_PER_CLEAR,
	ROTATION_WEEKLY_BOSSES,
	rotationWeeklyGoal,
	smissmasOn,
	type TunableOverrides,
	tunableChanges,
	tunableKeysSet,
	tunablesProblem,
	WEAPONS,
	weaponMasterySnapshotWith,
	weaponStrikeWith,
	withBossOverrides,
	withListedBossOverrides,
	withTunedBounties,
} from "../src/index";

// Example data only. The defaults (today's constants) are checked in
// tunables-defaults.test.ts.

/** A Tuesday in March 2027: no Smissmas goal runs that week. */
const WEEK = "2027-03-09";
const IN_WEEK = Date.parse(`${WEEK}T10:00:00.000Z`);

function tuned(overrides: TunableOverrides) {
	return effectiveTunables({ tunables: overrides });
}

describe("Tunables: checks", () => {
	test("out of range, wrong type, unknown section and key are refused in plain words", () => {
		expect(tunablesProblem({ dailyDuty: { punchXp: -5 } })).toBe(
			"Tunable dailyDuty.punchXp must be a whole number from 0 to 100000"
		);
		expect(tunablesProblem({ dailyDuty: { punchXp: 1.5 } })).toBe(
			"Tunable dailyDuty.punchXp must be a whole number from 0 to 100000"
		);
		expect(tunablesProblem({ dailyDuty: { nope: 1 } })).toBe(
			"Unknown tunable dailyDuty.nope"
		);
		expect(tunablesProblem({ nope: {} })).toBe("Unknown tunable section nope");
		expect(tunablesProblem({ classMastery: { rankXp: [1, 2, 3] } })).toBe(
			"Tunable classMastery.rankXp must have 5 entries"
		);
		expect(tunablesProblem({ plugin: { chatTitles: "yes" } })).toBe(
			"Tunable plugin.chatTitles must be true or false"
		);
		expect(tunablesProblem({ smissmas: { theme: "maybe" } })).toBe(
			"Tunable smissmas.theme must be one of auto, on, off"
		);
		expect(
			tunablesProblem({
				weaponMastery: { stepGoals: { "not-a-weapon": [1, 2, 3, 4, 5] } },
			})
		).toBe("Tunable weaponMastery.stepGoals has an unknown id not-a-weapon");
		expect(
			tunablesProblem({ robotTiers: { gradeSplit: [50, 28, 14, 6, 3] } })
		).toBe("Tunable robotTiers.gradeSplit must add up to 100");
		expect(tunablesProblem({ streakRewards: { rerollDay: 3 } })).toBe(
			"Tunable streakRewards: two star rewards on the same day"
		);
		expect(tunablesProblem({ dailyDuty: { punchXp: 250 } })).toBeUndefined();
	});

	test("a stored value that fails its check stays at its default", () => {
		const values = effectiveTunables({
			tunables: {
				dailyDuty: { punchXp: -1, punchScrap: 2 },
			} as unknown as TunableOverrides,
		});
		expect(values.dailyDuty.punchXp).toBe(100);
		expect(values.dailyDuty.punchScrap).toBe(2);
	});
});

describe("Tunables: overrides", () => {
	test("a payout uses an override", () => {
		const values = tuned({
			dailyDuty: { punchXp: 250 },
			streakRewards: { bannerXp: 2000 },
		});
		expect(dutyPunchXpWith(1, values)).toBe(250);
		expect(dutyPunchXpWith(14, values)).toBe(2250);
		expect(
			weaponStrikeWith(
				"quartermaster:pyro",
				tuned({ weaponMastery: { quartermasterXp: 7777 } })
			)?.xp
		).toBe(7777);
		expect(
			classMasteryXp(
				"pyro:5",
				tuned({ classMastery: { rankXp: [1, 2, 3, 4, 5] } })
			)
		).toBe(5);
		const bounty = MVM_ROBOT_BOUNTIES.find((entry) => entry.tier === "regular");
		expect(
			bountyXpWith(bounty?.id, tuned({ robotBounties: { regularXp: 999 } }))
		).toBe(999);
	});

	test("step goals change where a weapon stands", () => {
		const weapon = WEAPONS[0];
		if (!weapon) {
			throw new Error("no weapon");
		}
		const counts = { [weapon.id]: { kills: 1, worn: 1, healing: 1 } };
		const values = tuned({
			weaponMastery: { stepGoals: { [weapon.id]: [1, 9, 9, 9, 9] } },
		});
		expect(
			weaponMasterySnapshotWith(counts, values)[weapon.id]?.rank
		).toBeGreaterThanOrEqual(1);
	});

	test("bounties off leave the game server list", () => {
		const rows = MVM_ROBOT_BOUNTIES.flatMap((bounty) =>
			bountyContractRows(bounty)
		);
		expect(
			withTunedBounties(
				[...rows, { id: "other" }],
				tuned({ robotBounties: { enabled: false } })
			)
		).toEqual([{ id: "other" }]);
	});

	test("Smissmas by its switch and dates", () => {
		expect(
			smissmasOn(DEFAULT_TUNABLES, Date.parse("2026-12-10T00:00:00Z"))
		).toBe(true);
		expect(
			smissmasOn(DEFAULT_TUNABLES, Date.parse("2027-03-10T00:00:00Z"))
		).toBe(false);
		expect(
			smissmasOn(
				tuned({ smissmas: { theme: "on" } }),
				Date.parse("2027-03-10T00:00:00Z")
			)
		).toBe(true);
		expect(
			smissmasOn(
				tuned({ smissmas: { theme: "off" } }),
				Date.parse("2026-12-10T00:00:00Z")
			)
		).toBe(false);
	});

	test("changes and the keys set, for the history", () => {
		expect(tunableKeysSet({ dailyDuty: { punchXp: 250 } })).toEqual([
			"dailyDuty.punchXp",
		]);
		expect(tunableChanges({}, { dailyDuty: { punchXp: 250 } })).toEqual([
			{ key: "dailyDuty.punchXp", new: 250, old: 100 },
		]);
		expect(tunableChanges({ dailyDuty: { punchXp: 250 } }, {})).toEqual([
			{ key: "dailyDuty.punchXp", new: 100, old: 250 },
		]);
	});

	test("game servers get their fields, and which ones an admin set", () => {
		const overrides: TunableOverrides = {
			plugin: { extractionEvery: 5 },
			robotTiers: { perMilleCap: 300 },
		};
		const payload = pluginTunables(
			tuned(overrides),
			overrides,
			Date.parse("2027-03-10T00:00:00Z")
		);
		expect(Object.keys(payload).sort()).toEqual([...PLUGIN_TUNABLE_FIELDS]);
		expect(payload.extractionEvery).toBe(5);
		expect(payload.tierPerMilleCap).toBe(300);
		expect(payload.set).toEqual(["extractionEvery", "tierPerMilleCap"]);
		expect(payload.smissmasOn).toBe(false);
		expect("plugin" in publicTunables(DEFAULT_TUNABLES)).toBe(false);
	});
});

describe("Boss overrides", () => {
	const defaultBoss = rotationWeeklyGoal(IN_WEEK).boss.robotId;
	const other =
		ROTATION_WEEKLY_BOSSES.find((boss) => boss.robotId !== defaultBoss)
			?.robotId ?? "";

	test("with nothing set the rotation builds exactly what it did", () => {
		expect(bossRotationHooks(undefined)).toBeUndefined();
		expect(bossRotationHooks({})).toBeUndefined();
		const setup = withBossOverrides(DEFAULT_COMMUNITY_GOALS, {}, {});
		expect(setup.goals).toBe(DEFAULT_COMMUNITY_GOALS);
		expect(communityGoalsFor(setup.goals, IN_WEEK, setup.options)).toEqual(
			communityGoalsFor(DEFAULT_COMMUNITY_GOALS, IN_WEEK)
		);
	});

	test("a disabled boss leaves the rotation", () => {
		const hooks = bossRotationHooks({
			bosses: { [defaultBoss]: { enabled: false } },
		});
		for (let week = 0; week < 40; week++) {
			const at = IN_WEEK + week * 7 * 86_400_000;
			const goal = rotationWeeklyGoal(at, { bosses: hooks });
			expect(goal.boss.robotId).not.toBe(defaultBoss);
		}
	});

	test("a pinned boss runs its week, and only that week", () => {
		const overrides = {
			pins: [{ at: WEEK, bossId: other, cadence: "weekly" as const }],
		};
		const setup = withBossOverrides(DEFAULT_COMMUNITY_GOALS, {}, overrides);
		expect(
			communityGoalsFor(setup.goals, IN_WEEK, setup.options).weekly.boss.robotId
		).toBe(other);
		const nextWeek = IN_WEEK + 7 * 86_400_000;
		expect(
			communityGoalsFor(setup.goals, nextWeek, setup.options).weekly.boss
				.robotId
		).toBe(rotationWeeklyGoal(nextWeek).boss.robotId);
		expect(bossOverridesProblems(overrides)).toEqual([]);
		expect(
			bossOverridesProblems({
				pins: [{ at: "2027-03-10", bossId: other, cadence: "weekly" }],
			})[0]
		).toContain("a Tuesday");
	});

	test("an edit changes the fight it builds, and reset to default restores it", () => {
		const overrides = {
			bosses: {
				[defaultBoss]: {
					patch: {
						boss: { name: "Renamed" },
						maxHp: 123_000,
						orderEdits: { "half-way": { healOnMiss: 7 } },
					},
				},
			},
		};
		const setup = withBossOverrides(DEFAULT_COMMUNITY_GOALS, {}, overrides);
		const goal = communityGoalsFor(setup.goals, IN_WEEK, setup.options).weekly;
		expect(goal.maxHp).toBe(123_000);
		expect(goal.boss.name).toBe("Renamed");
		expect(
			goal.objectives.pinned.find((order) => order.id === "half-way")
				?.healOnMiss
		).toBe(7);
		expect(goal.id).toBe(rotationWeeklyGoal(IN_WEEK).id);
		expect(bossOverridesProblems(overrides)).toEqual([]);
		const reset = withBossOverrides(
			DEFAULT_COMMUNITY_GOALS,
			{},
			{ bosses: {} }
		);
		expect(
			communityGoalsFor(reset.goals, IN_WEEK, reset.options).weekly
		).toEqual(rotationWeeklyGoal(IN_WEEK));
	});

	test("the community goal rules refuse a bad edit with a plain message", () => {
		const problems = bossOverridesProblems({
			bosses: {
				[defaultBoss]: { patch: { phaseEdits: { "1": { armor: 0 } } } },
			},
		});
		expect(problems).toContain(
			`Boss ${defaultBoss}: phase 1: armor must be above 0, at most 1`
		);
		expect(
			bossOverridesProblems({ bosses: { nobody: { enabled: false } } })
		).toEqual(["Unknown boss nobody"]);
	});

	test("a boss of Admin's own joins the roster and can be pinned", () => {
		const custom = {
			cadence: "weekly" as const,
			epithet: "Made in the admin panel",
			flavour: "Example only.",
			id: "example-custom",
			kit: { critHours: { announced: true, name: "Overheat" } },
			name: "Example Custom",
			phaseLine: "It is overheating.",
			phaseName: "Overheat",
			robotId: defaultBoss,
			title: "EXAMPLE CUSTOM",
			weak: "busters",
			weakMultiplier: 2,
		};
		const overrides = {
			custom: [custom],
			pins: [{ at: WEEK, bossId: custom.id, cadence: "weekly" as const }],
		};
		expect(bossOverridesProblems(overrides)).toEqual([]);
		const setup = withBossOverrides(DEFAULT_COMMUNITY_GOALS, {}, overrides);
		expect(
			communityGoalsFor(setup.goals, IN_WEEK, setup.options).weekly.boss.name
		).toBe("Example Custom");
		expect(
			listBosses(overrides).some(
				(row) => row.id === custom.id && row.kind === "custom"
			)
		).toBe(true);
	});

	test("a fixed order cycles the roster", () => {
		const order = [other, defaultBoss];
		const hooks = bossRotationHooks({ order: { weekly: order } });
		const index = communityWeekWindowAt(IN_WEEK).index;
		const goal = rotationWeeklyGoal(IN_WEEK, { bosses: hooks });
		expect(goal.boss.robotId).toBe(order[index % 2] ?? "");
	});

	test("a listed goal can be disabled, so the rotation takes its time", () => {
		const listed = DEFAULT_COMMUNITY_GOALS.find(
			(goal) => goal.cadence === "weekly"
		);
		if (!listed) {
			throw new Error("no listed weekly goal");
		}
		const goals = withListedBossOverrides(DEFAULT_COMMUNITY_GOALS, {
			bosses: { [listed.id]: { enabled: false } },
		});
		const at = Date.parse(listed.startsAt) + 3_600_000;
		expect(communityGoalsFor(goals, at).weekly.id).not.toBe(listed.id);
		expect(applyBossPatch(listed, undefined)).toBe(listed);
	});

	test("the preview: a quarter over the planned pace beats it, 70% does not", () => {
		const goal = bossFightAt("weekly", IN_WEEK);
		if (!goal) {
			throw new Error("no goal");
		}
		const preview = previewBossFight(goal);
		expect(preview.plannedClears).toBe(
			Math.round(goal.maxHp / ROTATION_DAMAGE_PER_CLEAR)
		);
		const status = Object.fromEntries(
			preview.curves.map((curve) => [curve.pace, curve.status])
		);
		expect(status["1.25"]).toBe("defeated");
		expect(status["0.7"]).toBe("escaped");
		expect(preview.curves[0]?.hp[0]?.hp).toBe(goal.maxHp);
		expect(
			bossFightAt("weekly", IN_WEEK, { bossId: other })?.boss.robotId
		).toBe(other);
	});

	test("rotation sizing tunables size the bosses", () => {
		const values = tuned({ communityGoals: { weeklyClears: 200 } });
		const hooks = bossRotationHooks(undefined, values);
		expect(rotationWeeklyGoal(IN_WEEK, { bosses: hooks }).maxHp).toBe(
			2 * rotationWeeklyGoal(IN_WEEK).maxHp
		);
	});
});
