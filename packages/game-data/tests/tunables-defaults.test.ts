import { describe, expect, test } from "bun:test";

import {
	ACHIEVEMENT_TIERS,
	BAR_EARNINGS,
	BIG_SQUAD_TEAM_SIZE,
	barEarningsWith,
	battlePassProgress,
	battlePassProgressWith,
	bountyContractRows,
	bountyXpWith,
	CHECK_IN_STREAKS,
	COLLECTOR_POINTS,
	classMasteryXp,
	collectorLevel,
	collectorLevelWith,
	collectorPointsWith,
	DEFAULT_SEASON,
	DEFAULT_TUNABLES,
	DUTY_STREAK_REWARDS,
	dutyPunchXp,
	dutyPunchXpWith,
	dutyStreakRewardsWith,
	effectiveTunables,
	MASTERY_RANKS,
	MVM_ROBOT_BOUNTIES,
	PARTY_MAX_INVITES,
	PARTY_MAX_MEMBERS,
	PLAYLISTS,
	QUARTERMASTER_XP,
	type RecruitDrive,
	ROTATION_DAMAGE_PER_CLEAR,
	ROTATION_REPAIR_SHARE,
	ROTATION_SEASON_CLEARS,
	ROTATION_WEEKLY_CLEARS,
	recruitXp,
	recruitXpWith,
	SMISSMAS_CONTRACTS,
	STOCK_TEAM_SIZE,
	smissmasContractsWith,
	TUNABLE_SECTIONS,
	tunablesProblem,
	WEAPON_MILESTONES,
	WEAPON_RANKS,
	WEAPONS,
	weaponMasterySnapshot,
	weaponMasterySnapshotWith,
	weaponRanksHeld,
	weaponStrike,
	weaponStrikeWith,
	withTunedBounties,
} from "../src/index";

// The tunables' defaults are today's constants, so nothing changes on deploy.
// Checks and overrides are in tunables.test.ts. Example data only.

describe("Tunables: defaults are today's constants (no change on deploy)", () => {
	test("every section and field is declared once, with a default in its range", () => {
		const ids = TUNABLE_SECTIONS.map((section) => section.id);
		expect(new Set(ids).size).toBe(ids.length);
		for (const section of TUNABLE_SECTIONS) {
			const keys = section.fields.map((field) => field.key);
			expect(new Set(keys).size).toBe(keys.length);
		}
		// The defaults pass their own checks.
		expect(tunablesProblem(DEFAULT_TUNABLES)).toBeUndefined();
		expect(effectiveTunables({})).toBe(DEFAULT_TUNABLES);
		expect(effectiveTunables({ tunables: {} })).toBe(DEFAULT_TUNABLES);
	});

	test("XP tables read the constants", () => {
		expect(DEFAULT_TUNABLES.classMastery.rankXp).toEqual(
			MASTERY_RANKS.map((rank) => rank.xp)
		);
		expect(DEFAULT_TUNABLES.weaponMastery.rankXp).toEqual(
			WEAPON_RANKS.map((rank) => rank.xp)
		);
		expect(DEFAULT_TUNABLES.weaponMastery.quartermasterXp).toBe(
			QUARTERMASTER_XP
		);
		expect(DEFAULT_TUNABLES.weaponMastery.milestoneXp).toEqual(
			WEAPON_MILESTONES.map((milestone) => milestone.xp)
		);
		expect(DEFAULT_TUNABLES.achievements.tierXp).toEqual(
			ACHIEVEMENT_TIERS.map((tier) => tier.xp)
		);
		expect(DEFAULT_TUNABLES.recruitment.streakXp).toEqual(
			CHECK_IN_STREAKS.map((entry) => entry.xp)
		);
		expect(DEFAULT_TUNABLES.communityGoals).toEqual({
			damagePerClear: ROTATION_DAMAGE_PER_CLEAR,
			repairShare: ROTATION_REPAIR_SHARE,
			seasonClears: ROTATION_SEASON_CLEARS,
			weeklyClears: ROTATION_WEEKLY_CLEARS,
		});
		expect(DEFAULT_TUNABLES.party.maxMembers).toBe(PARTY_MAX_MEMBERS);
		expect(DEFAULT_TUNABLES.party.maxInvites).toBe(PARTY_MAX_INVITES);
		expect(DEFAULT_TUNABLES.party.stockTeamSize).toBe(STOCK_TEAM_SIZE);
		expect(DEFAULT_TUNABLES.party.bigSquadTeamSize).toBe(BIG_SQUAD_TEAM_SIZE);
		const size = (id: string) =>
			PLAYLISTS.find((playlist) => playlist.id === id);
		expect(DEFAULT_TUNABLES.party.missionsMaxPlayers).toBe(
			size("missions")?.maxPlayers ?? -1
		);
		expect(DEFAULT_TUNABLES.party.expeditionsMaxPlayers).toBe(
			size("expeditions")?.maxPlayers ?? -1
		);
		expect(DEFAULT_TUNABLES.party.blitzMaxPlayers).toBe(
			size("blitz")?.maxPlayers ?? -1
		);
		expect(DEFAULT_TUNABLES.party.eliteMaxPlayers).toBe(
			size("elite")?.maxPlayers ?? -1
		);
		expect(DEFAULT_TUNABLES.party.eliteMinPlayers).toBe(
			size("elite")?.minPlayers ?? -1
		);
	});

	test("the rules with the defaults answer what the constants answer", () => {
		// A bar star's mark and reward name the whole day's bars; the rest is
		// the constant as it stands.
		expect(
			dutyStreakRewardsWith().map(({ mark: _m, reward: _r, ...rest }) => rest)
		).toEqual(DUTY_STREAK_REWARDS.map(({ mark: _m, reward: _r, ...rest }) => rest));
		expect(
			dutyStreakRewardsWith()
				.filter((entry) => entry.kind !== "bars")
				.map((entry) => [entry.mark, entry.reward])
		).toEqual(
			DUTY_STREAK_REWARDS.filter((entry) => entry.kind !== "bars").map(
				(entry) => [entry.mark, entry.reward]
			)
		);
		for (let day = 1; day <= 95; day++) {
			expect(dutyPunchXpWith(day)).toBe(dutyPunchXp(day));
		}
		for (let points = 0; points < 6000; points += 37) {
			expect(collectorLevelWith(points)).toEqual(collectorLevel(points));
		}
		expect(collectorPointsWith()).toEqual(COLLECTOR_POINTS as never);
		for (const levels of [DEFAULT_SEASON.passLevels, 60]) {
			for (let xp = 0; xp < 120_000; xp += 333) {
				expect(battlePassProgressWith(xp, levels)).toEqual(
					battlePassProgress(xp, levels)
				);
			}
		}
		const { dailyDuty: _duty, ...earnings } = barEarningsWith();
		const { dailyDuty: _constant, ...constants } = BAR_EARNINGS;
		expect(earnings).toEqual(constants);
		expect(smissmasContractsWith()).toEqual([...SMISSMAS_CONTRACTS]);
		for (const rank of [1, 2, 3, 4, 5]) {
			expect(classMasteryXp(`pyro:${rank}`)).toBe(
				MASTERY_RANKS[rank - 1]?.xp ?? -1
			);
		}
		expect(classMasteryXp("grand:1")).toBe(0);
	});

	test("recruitment XP is the same for any drive", () => {
		const drives: RecruitDrive[] = [
			{
				checkIns: { best: 0, streak: 0, today: false, total: 0 },
				done: [],
				referrals: { code: "a", enlisted: 0, steam: 0 },
			},
			{
				checkIns: { best: 31, streak: 4, today: true, total: 40 },
				done: ["enlist", "steam", "region", "call-up"],
				referrals: { code: "b", enlisted: 30, steam: 12 },
			},
		];
		for (const drive of drives) {
			expect(recruitXpWith(drive)).toBe(recruitXp(drive));
		}
	});

	test("weapon mastery ranks, strikes and titles are the same", () => {
		const counts: Record<string, Record<string, number>> = {};
		for (const [index, weapon] of WEAPONS.slice(0, 40).entries()) {
			counts[weapon.id] = {
				charges: index * 9,
				clears: index,
				giants: index * 7,
				healing: index * 9000,
				kills: index * 120,
				tankDamage: index * 3000,
				worn: index * 200,
				wornGiants: index * 3,
			};
		}
		const snapshot = weaponMasterySnapshot(counts);
		expect(weaponMasterySnapshotWith(counts)).toEqual(snapshot);
		for (const key of [
			...weaponRanksHeld(snapshot),
			"quartermaster:pyro",
			"arsenal:5",
			"arsenal:75",
		]) {
			expect(weaponStrikeWith(key)).toEqual(weaponStrike(key));
		}
	});

	test("robot bounties pay what they pay today", () => {
		for (const bounty of MVM_ROBOT_BOUNTIES) {
			expect(bountyXpWith(bounty.id)).toBe(bounty.reward.bonusXp);
		}
		const rows = MVM_ROBOT_BOUNTIES.flatMap((bounty) =>
			bountyContractRows(bounty)
		);
		expect(withTunedBounties(rows)).toBe(rows);
		expect(
			withTunedBounties(
				rows,
				effectiveTunables({ tunables: { robotBounties: { regularXp: 200 } } })
			)
		).toEqual(rows);
	});

	test("the robot tier tables are the plugin's", () => {
		const tiers = DEFAULT_TUNABLES.robotTiers;
		expect(tiers.xp).toEqual([0, 10, 25, 60, 150, 400]);
		expect(tiers.dropChance).toEqual([14, 25, 40, 65, 100, 100]);
		expect(tiers.gradeSplit).toEqual([50, 28, 14, 6, 2]);
		expect([
			tiers.perMilleStart,
			tiers.perMilleStep,
			tiers.perMilleCap,
		]).toEqual([110, 9, 280]);
		expect([tiers.maxScale, tiers.maxGiantScale, tiers.maxGiantHealth]).toEqual(
			[1.9, 2.2, 3]
		);
	});
});
