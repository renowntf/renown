// The Smissmas 2026 community bosses: what every one of them shares. Sizes,
// damage sources, the weekly vote, the Elf tiers and the lines every one
// says. Not re-exported.

import {
	ADMIN,
	contributorTiers,
	damageSource,
	stockVoice,
	type VoiceLines,
} from "./community-goals-authoring";
import {
	COMMUNITY_DAY_MS,
	COMMUNITY_HOUR_MS,
	COMMUNITY_WEEK_MS,
} from "./community-goals-counters";
import type {
	CommunityContributorTier,
	CommunityDamageSource,
	CommunityVoteOption,
} from "./community-goals-definition";
import {
	SMISSMAS_ADVANCED_MISSIONS,
	SMISSMAS_INTERMEDIATE_MISSIONS,
} from "./community-goals-smissmas-orders";

/** Saint Nickel's health, repairs and days; a weekly boss's health and
 * repairs; a week in days and hours. */
export const SMISSMAS_SEASON_HP = 1_000_000;
export const SMISSMAS_SEASON_REGEN = 300;
export const SMISSMAS_SEASON_DAYS = 35;
export const SMISSMAS_WEEKLY_HP = 150_000;
export const SMISSMAS_WEEKLY_REGEN = 200;
export const SMISSMAS_WEEK_DAYS = COMMUNITY_WEEK_MS / COMMUNITY_DAY_MS;
export const SMISSMAS_WEEK_HOURS = COMMUNITY_WEEK_MS / COMMUNITY_HOUR_MS;

/** Orders' weekly goals, so a daily part or an hour's pop asks for half of
 * what the pace brings in that time. `scale` as smissmasOrders takes it. */
export function paced(
	weekGoal: number,
	scale: number,
	span: "day" | "hour",
	hours = 1
) {
	const perWeek = weekGoal * scale;
	const per =
		span === "day"
			? perWeek / SMISSMAS_WEEK_DAYS
			: (perWeek / SMISSMAS_WEEK_HOURS) * hours;
	return Math.max(2, Math.round(per * 0.5));
}

/** Damage per count. `scale` 1 for the season, less for a weekly boss. */
export function smissmasSources(
	scale: number,
	featured: number
): CommunityDamageSource[] {
	const w = (value: number) => Math.round(value * scale * 100) / 100;
	return [
		damageSource(
			"missions",
			"missionsCompleted",
			w(1500),
			"Workshops saved (missions)",
			"cleared",
			["mission", "missions"]
		),
		damageSource(
			"featured",
			"missionsCompleted",
			w(3000),
			"Top of the list (featured missions)",
			"cleared",
			["featured mission", "featured missions"],
			{
				rotate: {
					count: featured,
					pool: [
						...SMISSMAS_INTERMEDIATE_MISSIONS,
						...SMISSMAS_ADVANCED_MISSIONS,
					],
				},
			}
		),
		damageSource(
			"waves",
			"wavesCleared",
			w(100),
			"Toy waves stopped (waves)",
			"cleared",
			["wave", "waves"]
		),
		damageSource(
			"robots",
			"robotsKilled",
			w(5),
			"Toy soldiers scrapped (robots)",
			"destroyed",
			["robot", "robots"]
		),
		damageSource(
			"giants",
			"giantsKilled",
			w(60),
			"Giant nutcrackers felled (giants)",
			"destroyed",
			["giant", "giants"]
		),
		damageSource(
			"tanks",
			"tanksDestroyed",
			w(250),
			"Coal trains derailed (Tanks)",
			"destroyed",
			["Tank", "Tanks"]
		),
		damageSource(
			"busters",
			"sentryBustersDestroyed",
			w(40),
			"Sentry Busters kept from the tree",
			"stopped",
			["Sentry Buster", "Sentry Busters"]
		),
		damageSource(
			"resets",
			"bombResets",
			w(20),
			"Bombs sent up the chimney (resets)",
			"reset the bomb",
			["time", "times"]
		),
		damageSource(
			"revives",
			"revives",
			w(10),
			"Teammates thawed out (revives)",
			"revived",
			["teammate", "teammates"]
		),
		// Credits are presents: every one a merc picks up is one taken back.
		damageSource(
			"presents",
			"creditsCollected",
			w(0.05),
			"Presents taken back (credits)",
			"took back",
			["present", "presents"]
		),
		damageSource(
			"duty",
			"dutyPunches",
			w(25),
			"Smissmas shifts worked (daily duty)",
			"punched in",
			["time", "times"]
		),
	];
}

export const SMISSMAS_VOTE: readonly CommunityVoteOption[] = [
	{
		damageMultiplier: 1.2,
		id: "bigger-target",
		line: "A bigger stocking to aim at: every hit lands 20% harder, but the elves repair twice as fast.",
		name: "Extra Large Stocking",
		regenMultiplier: 2,
	},
	{
		damageMultiplier: 0.9,
		id: "slow-and-steady",
		line: "All is calm: hits land 10% softer, and repairs run at half speed.",
		name: "Silent Night",
		regenMultiplier: 0.5,
	},
	{
		damageMultiplier: 1.35,
		id: "spiked-eggnog",
		line: "Everybody hits 35% harder. So does the repair crew: triple speed.",
		name: "Spiked Eggnog",
		regenMultiplier: 3,
	},
	{
		damageMultiplier: 0.85,
		id: "cold-snap",
		line: "The workshop freezes over: no repairs at all, but cold fingers hit 15% softer.",
		name: "Cold Snap",
		regenMultiplier: 0,
	},
	{
		damageMultiplier: 1.1,
		id: "carolers",
		line: "Carolers at the gate cheer you on: 10% harder hits, a quarter faster repairs.",
		name: "Carolers at the Gate",
		regenMultiplier: 1.25,
	},
	{
		damageMultiplier: 1,
		id: "early-to-bed",
		line: "The elves go to bed early. Repairs run at half speed; nothing else changes.",
		name: "Early to Bed",
		regenMultiplier: 0.5,
	},
];

/** Bronze to Australium Elf: `scale` multiplies the damage, `xp` the pay. */
export function smissmasTiers(
	scale: number,
	xp: number
): CommunityContributorTier[] {
	const d = (value: number) => Math.round(value * scale);
	const x = (value: number) => Math.round(value * xp);
	return contributorTiers(
		"Elf",
		[d(1000), d(10_000), d(40_000), d(100_000)],
		[x(500), x(1500), x(3000), x(6000)]
	);
}

/** Lines every Smissmas boss shares; each boss adds its own on top. */
export function smissmasVoice(boss: string, own: VoiceLines = {}): VoiceLines {
	return {
		...stockVoice(boss, {
			defeated: [
				{
					by: ADMIN,
					line: "It is down. Mann Co. thanks you. Do not expect a card.",
				},
				{
					by: ADMIN,
					line: "Well done, mercenaries. Somebody sweep up the tinsel.",
				},
			],
			escaped: "Merry Smissmas, gentlemen. I will be back next year.",
			missed: "Coal, Administrator. Coal for every one of them.",
			repair: "Elves do not unionise, Administrator. They do not sleep either.",
			sabotage: "My engineers work through the holidays. Unlike yours.",
			start: [
				{
					by: ADMIN,
					line: "A giant robot is loose in the workshop. Do something about it.",
				},
			],
		}),
		...own,
	};
}
