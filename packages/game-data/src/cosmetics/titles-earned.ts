// Titles earned by one deed: the recruitment drive, feats, community goals,
// daily duty and the Smissmas lists.

import { LAUNCH_UPDATE } from "../launch-update";
import { contract, earned, grant, kebab, SMISSMAS_SEASON_ID } from "./builders";
import type { CosmeticEarnRule, CosmeticItem, CosmeticQuality } from "./types";

/** Recruitment drive titles (game-data recruitment.ts EARLY_REWARDS). */
const DRIVE_TITLES: readonly [string, string, string][] = [
	["title-day-one", "Day One", "Report for duty 30 days in a row on the drive"],
	["title-squad-leader", "Squad Leader", "Bring in 3 friends on the drive"],
	[
		"title-drill-sergeant",
		"Drill Sergeant",
		"Bring in 10 friends on the drive",
	],
];

const driveTitles: CosmeticItem[] = DRIVE_TITLES.map(([id, name, how]) => ({
	blurb: `Earned before the servers opened: ${how.toLowerCase()}.`,
	id,
	kind: "title",
	name,
	quality: "genuine",
	season: "season-0",
	source: earned(how, { reward: id, type: "recruitDrive" }),
}));

const FEAT_TITLES: [
	string,
	string,
	CosmeticQuality,
	CosmeticEarnRule,
	string?,
][] = [
	[
		"Extraction Specialist",
		"Bank 10 extractions",
		"unique",
		{ count: 10, stat: "extractions", type: "stat" },
	],
	[
		"Mission Control",
		"Season pass",
		"unique",
		{ pass: "season-pass", type: "pass" },
	],
	[
		"Five-Star General",
		"Every mission at 5 stars",
		"strange",
		{ feat: "every-mission-five-stars", type: "feat" },
	],
	[
		"Founding Merc",
		`Played or enlisted before ${LAUNCH_UPDATE.shortName} update`,
		"genuine",
		{
			rules: [
				{ seasonNumber: 0, type: "playedSeason" },
				{ reward: "founding-merc", type: "recruitDrive" },
			],
			type: "anyOf",
		},
		"season-0",
	],
];

const featTitles: CosmeticItem[] = FEAT_TITLES.map(
	([name, how, quality, rule, season]) => ({
		blurb: `Earned: ${how}.`,
		id: `title-${kebab(name)}`,
		kind: "title",
		name,
		quality,
		source: earned(how, rule),
		...(season ? { season } : {}),
	})
);

/** Community goal titles (community-goals*.ts), granted by the API when a
 * community boss goes down: name, how, Smissmas or not. */
const COMMUNITY_GOAL_TITLES: readonly [string, string, boolean][] = [
	[
		"Naughty Listed",
		"Help bring down Saint Nickel, the Smissmas 2026 community boss",
		true,
	],
	["Home for Smissmas", "Bring down Saint Nickel with a week to spare", true],
	[
		"Fruitcake Survivor",
		"Help bring down The Fruitcake, a Smissmas 2026 weekly boss",
		true,
	],
	[
		"Unwrapped",
		"Help bring down Major Gift Wrap, a Smissmas 2026 weekly boss",
		true,
	],
	[
		"Sleigh Breaker",
		"Help bring down Sir Sleighs-a-Lot, a Smissmas 2026 weekly boss",
		true,
	],
	[
		"Chestnut Cracker",
		"Help bring down The Chestnut Roaster, a Smissmas 2026 weekly boss",
		true,
	],
	[
		"Stocking Stuffed",
		"Help bring down The Stocking Stuffer, a Smissmas 2026 weekly boss",
		true,
	],
	["Gray Mann's Nemesis", "Help bring down a season community boss", false],
	["Clockwork Crusher", "Help bring down a weekly community boss", false],
];

function communityGoalTitles(): CosmeticItem[] {
	return COMMUNITY_GOAL_TITLES.map(([name, how, smissmas]) => {
		const id = `title-${kebab(name)}`;
		return {
			blurb: `Earned: ${how}.`,
			id,
			kind: "title",
			name,
			quality: smissmas ? "genuine" : "unique",
			source: earned(how, grant(id)),
			...(smissmas ? { season: SMISSMAS_SEASON_ID } : {}),
		};
	});
}

const otherTitles: CosmeticItem[] = [
	{
		blurb:
			"For a merc whose code is in Renown: a commit or a merged pull request in the renowntf repositories on GitHub.",
		id: "title-contributor",
		kind: "title",
		name: "Contributor",
		quality: "genuine",
		source: earned(
			"Link a GitHub account with a commit or merged pull request in Renown",
			{ type: "contributor" }
		),
	},
	{
		blurb:
			"For a merc who boosts the Renown Discord server. Kept while the boost lasts.",
		id: "title-server-booster",
		kind: "title",
		name: "Server Booster",
		quality: "unusual",
		source: earned("Link Discord and boost the Renown Discord server", {
			type: "discordBooster",
		}),
	},
	{
		blurb: "A full daily duty card: 30 days in a row.",
		id: "title-never-late",
		kind: "title",
		name: "Never Late",
		quality: "unique",
		source: earned("Daily duty, a full 30-day card", grant("title-never-late")),
	},
	{
		blurb: "Proof you did the delivering.",
		id: "smissmas-title-naughty-list",
		kind: "title",
		name: "Naughty List",
		quality: "genuine",
		season: SMISSMAS_SEASON_ID,
		source: earned(
			'The "Making a list" Smissmas contract',
			contract("smissmas-naughty-list")
		),
	},
	{
		blurb: "For the merc who never left anyone behind.",
		id: "smissmas-title-nice-list",
		kind: "title",
		name: "Nice List",
		quality: "genuine",
		season: SMISSMAS_SEASON_ID,
		source: earned(
			'The "Checking it twice" Smissmas contract',
			contract("smissmas-nice-list")
		),
	},
	...communityGoalTitles(),
];

/** Drive, feat, community goal and other titles, in catalog order. */
export const earnedTitles: CosmeticItem[] = [
	...driveTitles,
	...featTitles,
	...otherTitles,
];
