// Items other game-data rules pay: the Smissmas contracts (smissmas.ts) and
// the level milestones (levels.ts).

import {
	contract,
	earned,
	grant,
	kebab,
	MASTERY_CLASSES,
	SMISSMAS_SEASON_ID,
} from "./builders";
import type { CosmeticItem } from "./types";

/**
 * The paint, banner and frame the Smissmas contracts pay (smissmas.ts,
 * SMISSMAS_REWARDS), so a merc who earned one owns it in the Locker. The
 * paint is also on the Smissmas pass. Earned, never sold. The Naughty List
 * and Nice List titles and the Santa hat are with the titles and hats.
 */
export const smissmasContractItems: CosmeticItem[] = [
	{
		blurb: "A RED and green name paint for your profile and the live board.",
		color: "#b8383b",
		color2: "#4c6b22",
		id: "smissmas-paint-spirit",
		kind: "paint",
		name: "Smissmas Spirit",
		quality: "genuine",
		season: SMISSMAS_SEASON_ID,
		source: earned(
			'The "Gift-wrapped" Smissmas contract, or the Smissmas pass',
			{
				rules: [
					contract("smissmas-gift-wrapped"),
					grant("smissmas-paint-spirit"),
				],
				type: "anyOf",
			}
		),
	},
	{
		blurb: "The Foundry under a foot of snow, lights on the gantry.",
		id: "smissmas-banner-snowed-in",
		image: "/assets/tf2/background-winter.png",
		kind: "banner",
		name: "Snowed-in Foundry",
		quality: "genuine",
		season: SMISSMAS_SEASON_ID,
		source: earned(
			'The "Twelve waves of Smissmas" Smissmas contract',
			contract("smissmas-twelve-waves")
		),
	},
	{
		blurb: "A profile frame strung with RED, green and gold lights.",
		effect: "string-lights",
		id: "smissmas-frame-string-lights",
		kind: "frame",
		name: "String Lights",
		quality: "genuine",
		season: SMISSMAS_SEASON_ID,
		source: earned(
			'The "Home for Smissmas" Smissmas contract',
			contract("smissmas-home-for-smissmas")
		),
	},
];

// Career prestige, season star and class level milestones pay these. The ids
// and names mirror levels.ts; the game-data tests check they match.

const PRESTIGE_NUMERALS = ["I", "II", "III", "IV", "V", "VI", "VII"];
const STAR_TITLE_ITEMS: readonly [string, number][] = [
	["Overtime", 5],
	["Double Shift", 10],
	["Company Man", 25],
];

export const levelItems: CosmeticItem[] = [
	...PRESTIGE_NUMERALS.map((numeral, index): CosmeticItem => {
		const id = `title-prestige-${index + 1}`;
		const rank = (index + 1) * 150 + 1;
		return {
			blurb: `Career rank ${rank}: Casual tier ${index + 2}.`,
			id,
			kind: "title",
			name: `Prestige ${numeral}`,
			quality: "strange",
			source: earned(`Reach career rank ${rank}`, grant(id)),
		};
	}),
	...STAR_TITLE_ITEMS.map(([name, stars]): CosmeticItem => {
		const id = `title-${kebab(name)}`;
		return {
			blurb: `${stars} season stars: XP past season level 100.`,
			id,
			kind: "title",
			name,
			quality: "unique",
			source: earned(`Earn ${stars} season stars in one season`, grant(id)),
		};
	}),
	...MASTERY_CLASSES.flatMap(([classId, label]): CosmeticItem[] => [
		{
			blurb: `${label} level 10: the class banner.`,
			id: `banner-class-${classId}`,
			image: `/assets/tf2/class-${classId}.png`,
			kind: "banner",
			name: `${label} Service Banner`,
			quality: "unique",
			source: earned(
				`Reach ${label} level 10`,
				grant(`banner-class-${classId}`)
			),
		},
		{
			blurb: `${label} level 25.`,
			id: `title-veteran-${classId}`,
			kind: "title",
			name: `Veteran ${label}`,
			quality: "unique",
			source: earned(
				`Reach ${label} level 25`,
				grant(`title-veteran-${classId}`)
			),
		},
		{
			blurb: `${label} level 50, the top.`,
			id: `title-${classId}-lifer`,
			kind: "title",
			name: `${label} Lifer`,
			quality: "strange",
			source: earned(
				`Reach ${label} level 50`,
				grant(`title-${classId}-lifer`)
			),
		},
	]),
];
