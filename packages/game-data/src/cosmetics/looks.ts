// What a merc wears: name paints, hats and the unusual effects behind them.

import {
	contract,
	earned,
	FINISHER,
	grant,
	ICONS,
	kebab,
	metal,
	RECLAIMED,
	REFINED,
	SCREAM_FORTRESS,
	SMISSMAS_SEASON_ID,
} from "./builders";
import type { CosmeticEarnRule, CosmeticItem } from "./types";

// Paints --------------------------------------------------------------------

const PAINTS: [string, string, number | null][] = [
	["A Color Similar to Slate", "#2F4F4F", 2 * RECLAIMED],
	["Drably Olive", "#808000", 2 * RECLAIMED],
	["Ye Olde Rustic Colour", "#7C6C57", 2 * RECLAIMED],
	["Mann Co. Orange", "#CF7336", REFINED],
	["Color No. 216-190-216", "#D8BED8", REFINED],
	["The Bitter Taste of Defeat and Lime", "#32CD32", REFINED],
	["Pink as Hell", "#FF69B4", 2 * REFINED],
	["Noble Hatter's Violet", "#51384A", 2 * REFINED],
	["An Extraordinary Abundance of Tinge", "#E7E7E7", 2 * REFINED],
	["Team Spirit", "team", 3 * REFINED],
	["Australium Gold", "#E7B53B", null],
];

export const paints: CosmeticItem[] = PAINTS.map(([name, color, price]) => ({
	blurb:
		color === "team"
			? "Your name in RED or BLU, following your team."
			: price === null
				? "Gold with a slow shine. Never sold."
				: "Recolours your name on the site and in game chat.",
	color,
	id: `paint-${kebab(name)}`,
	image: `${ICONS}/paints/${kebab(name)}.webp`,
	kind: "paint",
	name,
	quality: price === null ? "strange" : "unique",
	source:
		price === null
			? earned("Earned with the Season finisher medal", FINISHER)
			: metal(price),
	...(price === null ? { shine: true } : {}),
}));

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

const hat = (name: string, classes: string[], scrap: number): CosmeticItem => ({
	blurb: classes.length
		? `A ${classes[0]} hat. Worn on your avatar and in the server.`
		: "Any class. Worn on your avatar and in the server.",
	classes,
	id: `hat-${kebab(name)}`,
	image: `${ICONS}/hats/${kebab(name)}.webp`,
	kind: "hat",
	name,
	quality: "unique",
	source: metal(scrap),
});

/** The Santa hat of the Smissmas season (game-data smissmas.ts, site). */
const SMISSMAS_YEAR = 2026;
const SANTA_HAT_ID = `smissmas-hat-santa-${SMISSMAS_YEAR}`;
const SANTA_HAT_PASS_LEVEL = 10;

const santaHat: CosmeticItem = {
	blurb: `The same Santa hat the robots got, dated ${SMISSMAS_YEAR}. Next Smissmas brings a different year.`,
	classes: [],
	id: SANTA_HAT_ID,
	image: `${ICONS}/festive/bmoc.webp`,
	kind: "hat",
	name: `Santa Hat ${SMISSMAS_YEAR}`,
	quality: "genuine",
	season: SMISSMAS_SEASON_ID,
	source: earned(
		`Season level ${SANTA_HAT_PASS_LEVEL}, or the "Stocking stuffers" Smissmas contract`,
		{
			// What the two payouts leave behind, whatever the season's number:
			// the pass grant (season-pass-store) and the finished contract.
			rules: [grant(SANTA_HAT_ID), contract("smissmas-stocking-stuffers")],
			type: "anyOf",
		}
	),
};

export const hats: CosmeticItem[] = [
	santaHat,
	...CLASS_HATS.flatMap(([playerClass, names]) =>
		names.map((name) => hat(name, [playerClass], 2 * REFINED))
	),
	...ALL_CLASS_HATS.map((name) => hat(name, [], 3 * REFINED)),
];

// Unusual effects -----------------------------------------------------------

/** Twelve effects; six are drawn, the rest borrow the nearest drawn look. */
const UNUSUALS: [string, string, string, CosmeticEarnRule][] = [
	[
		"Burning Flames",
		"burning-flames",
		"Clear an Elite Ops mission at 5 stars",
		{ playlist: "elite", stars: 5, type: "missionClear" },
	],
	[
		"Scorching Flames",
		"scorching-flames",
		"Finish every Elite Ops contract in a season",
		{ feat: "every-elite-contract-in-a-season", type: "feat" },
	],
	[
		"Circling TF Logo",
		"circling-tf-logo",
		"Reach season level 100",
		{ level: 100, type: "seasonLevel" },
	],
	[
		"Sunbeams",
		"sunbeams",
		"Bank 10 extraction hauls at 100%",
		{ feat: "ten-full-extraction-hauls", type: "feat" },
	],
	[
		"Green Energy",
		"green-energy",
		"Destroy 100 Sentry Busters (career)",
		{ count: 100, stat: "sentryBustersDestroyed", type: "stat" },
	],
	[
		"Purple Energy",
		"purple-energy",
		"Reach career level 150",
		{ level: 150, type: "careerLevel" },
	],
	[
		"Nuts n' Bolts",
		"circling-tf-logo",
		"Destroy 500 robot buildings",
		{ count: 500, stat: "buildingsDestroyed", type: "stat" },
	],
	[
		"Orbiting Planets",
		"circling-tf-logo",
		"Clear every stock map once",
		{ feat: "every-stock-map-cleared", type: "feat" },
	],
	[
		"Haunted Ghosts",
		"green-energy",
		"Scream Fortress top contract",
		SCREAM_FORTRESS,
	],
	[
		"Stormy Storm",
		"purple-energy",
		"Win a wave with your whole squad down but you",
		{ feat: "last-merc-standing-wave", type: "feat" },
	],
	[
		"Smoking",
		"burning-flames",
		"Top the damage board in a full 10-merc run",
		{ feat: "top-damage-full-run", type: "feat" },
	],
	[
		"Massed Flies",
		"circling-tf-logo",
		"Get revived 100 times",
		{ feat: "revived-100-times", type: "feat" },
	],
];

export const unusuals: CosmeticItem[] = UNUSUALS.map(
	([name, effect, how, rule]) => ({
		blurb: "Plays behind your hat, on the site and in the server. Never sold.",
		effect,
		id: `unusual-${kebab(name)}`,
		kind: "unusual",
		name,
		quality: "unusual",
		source: earned(how, rule),
	})
);
