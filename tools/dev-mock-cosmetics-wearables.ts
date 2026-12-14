// What a merc wears by name in the cosmetics mock (see dev-mock-cosmetics.ts):
// paints, titles (with the Smissmas ones) and hats. EXAMPLE DATA ONLY.

import {
	battlePassSeasonAt,
	DEFAULT_SEASON,
	SANTA_HAT,
	SMISSMAS_CONTRACTS,
	SMISSMAS_REWARDS,
	SMISSMAS_YEAR,
} from "../packages/game-data/src/index";
import type {
	CosmeticItem,
	CosmeticQuality,
} from "../apps/web/src/components/cosmetics/types";
import {
	bars,
	catalogWords,
	earned,
	free,
	ICONS,
	kebab,
} from "./dev-mock-cosmetics-source";

// Paints --------------------------------------------------------------------

const PAINTS: [string, string, number | string, boolean?][] = [
	["A Color Similar to Slate", "#2F4F4F", 6],
	["Drably Olive", "#808000", 6],
	["Ye Olde Rustic Colour", "#7C6C57", 6],
	["Mann Co. Orange", "#CF7336", 9],
	["Color No. 216-190-216", "#D8BED8", 9],
	["The Bitter Taste of Defeat and Lime", "#32CD32", 9],
	["Pink as Hell", "#FF69B4", 18],
	["Noble Hatter's Violet", "#51384A", 18],
	["An Extraordinary Abundance of Tinge", "#E7E7E7", 18],
	["Team Spirit", "team", 27],
	["Australium Gold", "#E7B53B", "Earned with the Season finisher medal", true],
];

export const paints: CosmeticItem[] = PAINTS.map(
	([name, color, price, shine]) => ({
		blurb:
			color === "team"
				? "Your name in RED or BLU, following your team."
				: shine
					? "Gold with a slow shine. Never sold."
					: "Recolours your name on the site and in game chat.",
		color,
		id: `paint-${kebab(name)}`,
		image: `${ICONS}/paints/${kebab(name)}.webp`,
		kind: "paint",
		name,
		quality: shine ? "strange" : "unique",
		source: typeof price === "number" ? bars(price) : earned(price),
		...(shine ? { shine: true } : {}),
	})
);

// Titles --------------------------------------------------------------------

/** TF2's Strange ranks; Renown counts 10 robots as one Strange kill. */
export const STRANGE_RANKS: [number, string][] = [
	[0, "Strange"],
	[10, "Unremarkable"],
	[25, "Scarcely Lethal"],
	[45, "Mildly Menacing"],
	[70, "Somewhat Threatening"],
	[100, "Uncharitable"],
	[135, "Notably Dangerous"],
	[175, "Sufficiently Lethal"],
	[225, "Truly Feared"],
	[275, "Spectacularly Lethal"],
	[350, "Gore-Spattered"],
	[500, "Wicked Nasty"],
	[750, "Positively Inhumane"],
	[999, "Totally Ordinary"],
	[1000, "Face-Melting"],
	[1500, "Rage-Inducing"],
	[2500, "Server-Clearing"],
	[5000, "Epic"],
	[7500, "Legendary"],
	[7616, "Australian"],
	[8500, "Hale's Own"],
];

export const strangeTitles: CosmeticItem[] = STRANGE_RANKS.map(
	([kills, name]) => ({
		blurb:
			kills === 0
				? "Every merc starts here."
				: `${kills.toLocaleString("en-US")} Strange kills (${(kills * 10).toLocaleString("en-US")} robots destroyed).`,
		id: `title-strange-${kebab(name)}`,
		kind: "title",
		name,
		quality: "strange",
		source:
			kills === 0
				? free
				: earned(`Destroy ${(kills * 10).toLocaleString("en-US")} robots`),
	})
);

const MEDAL_TITLES = [
	"Tank Buster",
	"Giant Slayer",
	"Field Medic",
	"Nest Breaker",
];
const FEAT_TITLES: [string, string, CosmeticQuality, string?][] = [
	["Extraction Specialist", "Bank 10 extractions", "unique"],
	["Mission Control", "Season pass", "unique"],
	["Five-Star General", "Every mission at 5 stars", "strange"],
	[
		"Founding Merc",
		catalogWords("title-founding-merc").how,
		"genuine",
		"season-0",
	],
];

// Smissmas -----------------------------------------------------------------

/** The season Smissmas falls in on the monthly schedule ("season-4"). */
export const SMISSMAS_SEASON_ID = battlePassSeasonAt(
	DEFAULT_SEASON,
	new Date(Date.UTC(SMISSMAS_YEAR, 11, 1))
).id;

const smissmasContractTitle = (rewardId: string) =>
	SMISSMAS_CONTRACTS.find(
		(contract) =>
			contract.id ===
			SMISSMAS_REWARDS.find((reward) => reward.id === rewardId)?.contractId
	)?.title ?? "a Smissmas contract";

/** The season's hat (game-data SANTA_HAT): TF2's B.M.O.C., dated. */
const santaHat: CosmeticItem = {
	blurb: `TF2's own Santa hat, dated ${SANTA_HAT.year}. Next Smissmas brings a different year.`,
	classes: [...SANTA_HAT.classes],
	id: SANTA_HAT.id,
	image: SANTA_HAT.image,
	kind: "hat",
	name: SANTA_HAT.label,
	quality: "genuine",
	season: SMISSMAS_SEASON_ID,
	source: earned(
		`Season level ${SANTA_HAT.passLevel}, or the "${smissmasContractTitle(SANTA_HAT.id)}" Smissmas contract`
	),
};

/** The two titles the Smissmas contracts pay. */
const smissmasTitles: CosmeticItem[] = SMISSMAS_REWARDS.filter(
	(reward) => reward.kind === "title"
).map((reward) => ({
	blurb: reward.detail,
	id: reward.id,
	kind: "title",
	name: reward.label,
	quality: "genuine",
	season: SMISSMAS_SEASON_ID,
	source: earned(`The "${smissmasContractTitle(reward.id)}" Smissmas contract`),
}));

// Class mastery's titles (game-data cosmetics/titles.ts).
const MASTERY_TITLES = [
	"Scout",
	"Soldier",
	"Pyro",
	"Demoman",
	"Heavy",
	"Engineer",
	"Medic",
	"Sniper",
	"Spy",
];
const masteryTitles: CosmeticItem[] = [
	...MASTERY_TITLES.map(
		(label): CosmeticItem => ({
			blurb: `Rank V of ${label} mastery.`,
			id: `title-${kebab(label)}-master`,
			kind: "title",
			name: `${label} Master`,
			quality: "unique",
			source: earned(`${label} mastery, Rank V`),
		})
	),
	{
		blurb: "All nine classes mastered.",
		id: "title-grand-mercenary",
		kind: "title",
		name: "Grand Mercenary",
		quality: "unique",
		source: earned("Master all nine classes"),
	},
];

export const titles: CosmeticItem[] = [
	...strangeTitles,
	...smissmasTitles,
	...masteryTitles,
	...MEDAL_TITLES.map(
		(name): CosmeticItem => ({
			blurb: `Comes with the ${name} season medal.`,
			id: `title-${kebab(name)}`,
			kind: "title",
			name,
			quality: "unique",
			season: "season-0",
			source: earned(`${name} medal`),
		})
	),
	...FEAT_TITLES.map(
		([name, how, quality, season]): CosmeticItem => ({
			blurb: `Earned: ${how}.`,
			id: `title-${kebab(name)}`,
			kind: "title",
			name,
			quality,
			source: earned(how),
			...(season ? { season } : {}),
		})
	),
];

// Hats ----------------------------------------------------------------------

const CLASS_HATS: [string, string[]][] = [
	["scout", ["Bonk Helm", "Batter's Helmet", "Baseball Bill's Sports Shine"]],
	["soldier", ["Killer's Kabuto", "Tyrant's Helm", "Stainless Pot"]],
	["pyro", ["Pyro's Beanie", "Brigade Helm", "Respectless Rubber Glove"]],
	[
		"demoman",
		["Glengarry Bonnet", "Scotsman's Stove Pipe", "Tippler's Tricorne"],
	],
	["heavy", ["Officer's Ushanka", "Football Helmet", "Tough Guy's Toque"]],
	["engineer", ["Mining Light", "Texas Ten Gallon", "Engineer's Cap"]],
	[
		"medic",
		["Prussian Pickelhaube", "Vintage Tyrolean", "Otolaryngologist's Mirror"],
	],
	["sniper", ["Trophy Belt", "Professional's Panama", "Master's Yellow Belt"]],
	["spy", ["Fancy Fedora", "Backbiter's Billycock", "Familiar Fez"]],
];
const ALL_CLASS_HATS = [
	"Team Captain",
	"Towering Pillar of Hats",
	"Mann Co. Cap",
	"Hat With No Name",
];

const hat = (name: string, classes: string[], price: number): CosmeticItem => ({
	blurb: classes.length
		? `A ${classes[0]} hat. Worn on your avatar and in the server.`
		: "Any class. Worn on your avatar and in the server.",
	classes,
	id: `hat-${kebab(name)}`,
	image: `${ICONS}/hats/${kebab(name)}.webp`,
	kind: "hat",
	name,
	quality: "unique",
	source: bars(price),
});

export const hats: CosmeticItem[] = [
	santaHat,
	...CLASS_HATS.flatMap(([playerClass, names]) =>
		names.map((name) => hat(name, [playerClass], 18))
	),
	...ALL_CLASS_HATS.map((name) => hat(name, [], 27)),
];
