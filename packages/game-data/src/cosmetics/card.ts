// The profile card: frames, avatar backgrounds, profile effects, nameplates
// and banners.

import { LAUNCH_UPDATE } from "../launch-update";
import {
	coin,
	earned,
	effectItems,
	FINISHER,
	free,
	grant,
	kebab,
	metal,
	REFINED,
	SCREAM_FORTRESS,
	SMISSMAS,
	SMISSMAS_SEASON_ID,
	TANK_MEDAL,
} from "./builders";
import type { CosmeticItem, CosmeticQuality, CosmeticSource } from "./types";

/** The launch update's pass, by the update's short name. */
const LAUNCH_PASS = `${LAUNCH_UPDATE.shortName} pass`;

export const frames: CosmeticItem[] = effectItems("frame", "frame", [
	[
		"casual-shell",
		"Casual Badge Shell",
		"Your season grade's badge. Changes as you level.",
		"unique",
		free,
	],
	[
		"hazard",
		"Hazard Stripe",
		"Yellow and black, as on the robot factory floor.",
		"unique",
		metal(2 * REFINED),
	],
	[
		"stamp",
		"Mann Co. Stamp",
		"A perforated postage-stamp edge.",
		"unique",
		metal(2 * REFINED),
	],
	[
		"blueprint",
		"Blueprint",
		"BLU engineering paper.",
		"unique",
		metal(2 * REFINED),
	],
	[
		"red-dossier",
		"RED Dossier",
		"A red folder tab.",
		"unique",
		metal(2 * REFINED),
	],
	[
		"australium",
		"Australium",
		"Solid gold. Never sold.",
		"strange",
		earned("Season finisher medal", FINISHER),
	],
	[
		"merasmus",
		"Merasmus' Ring",
		"A green arcane circle.",
		"haunted",
		earned("Scream Fortress", SCREAM_FORTRESS),
	],
]);

/** Avatar backgrounds. */
export const backdrops: CosmeticItem[] = effectItems("backdrop", "backdrop", [
	[
		"gravel",
		"Gravel Pit",
		"Plain grey gravel. Every merc starts with it.",
		"unique",
		free,
	],
	[
		"red-rays",
		"RED Rays",
		"A red burst behind your picture. It turns slowly on your card.",
		"unique",
		metal(REFINED),
	],
	[
		"blu-rays",
		"BLU Rays",
		"The same burst in Builders League blue.",
		"unique",
		metal(REFINED),
	],
	[
		"blueprint",
		"Blueprint",
		"A sheet of BLU engineering paper.",
		"unique",
		metal(2 * REFINED),
	],
	[
		"crate",
		"Supply Crate",
		"The side of a Mann Co. supply crate.",
		"unique",
		metal(2 * REFINED),
	],
	[
		"wrapping-paper",
		"Wrapping Paper",
		"Smissmas paper, torn off a present.",
		"genuine",
		earned("Smissmas event", SMISSMAS),
		SMISSMAS_SEASON_ID,
	],
	[
		"ectoplasm",
		"Ectoplasm",
		"It glows. It drifts. Do not touch it.",
		"haunted",
		earned("Scream Fortress", SCREAM_FORTRESS),
	],
	[
		"australium",
		"Australium",
		"A solid gold plate. Never sold.",
		"strange",
		earned("Tour of Duty coin, Australium tier", coin("tour-of-duty")),
	],
]);

export const profileEffects: CosmeticItem[] = effectItems(
	"profileEffect",
	"effect",
	[
		[
			"robot-invasion",
			"Robot Invasion",
			"Robot silhouettes march across the card.",
			"unique",
			metal(3 * REFINED),
		],
		[
			"money-rain",
			"Money Rain",
			"MvM credit bundles fall and bounce.",
			"unique",
			metal(3 * REFINED),
		],
		[
			"mann-co-stamp",
			"Mann Co. Stamp",
			"A big APPROVED stamp slams down.",
			"unique",
			metal(2 * REFINED),
		],
		[
			"upgrade-station",
			"Upgrade Station",
			"Blue upgrade sparks rise from the bottom.",
			"unique",
			metal(3 * REFINED),
		],
		[
			"tank-wreck",
			"Tank Wreck",
			"A tank rolls through and explodes.",
			"unique",
			earned("Tank Buster medal", TANK_MEDAL),
		],
		[
			"smissmas-snow",
			"Smissmas Snow",
			"Snow and drifting presents.",
			"genuine",
			earned("Winter event", SMISSMAS),
		],
		[
			"scream-fortress-fog",
			"Scream Fortress Fog",
			"Low fog with ghosts.",
			"haunted",
			earned("Halloween event", SCREAM_FORTRESS),
		],
		[
			"australium-rain",
			"Australium Rain",
			"Gold bars fall.",
			"strange",
			earned("Season finisher medal", FINISHER),
		],
	]
);

// Nameplates ----------------------------------------------------------------

const NAMEPLATES: [
	string,
	string | null,
	string,
	CosmeticSource,
	CosmeticQuality,
	string?,
][] = [
	[
		"Hazard Stripe",
		"hazard",
		"Hazard tape at both ends.",
		metal(REFINED),
		"unique",
	],
	[
		"Mann Co. Paper",
		"mann-paper",
		"Company letterhead.",
		metal(REFINED),
		"unique",
	],
	[
		"Blueprint",
		"blueprint",
		"BLU engineering paper.",
		metal(2 * REFINED),
		"unique",
	],
	[
		"RED Dossier",
		"red-dossier",
		"A red folder with a tab.",
		metal(2 * REFINED),
		"unique",
	],
	[
		"Gravel Pit",
		"gravel",
		"Crushed stone from Gravel Pit.",
		metal(REFINED),
		"unique",
	],
	[
		"Saxxy Gold",
		"saxxy",
		"Gold, as the statuette.",
		earned("Top 10 of a season leaderboard", {
			scope: "season",
			top: 10,
			type: "leaderboard",
		}),
		"strange",
	],
	// Not drawn yet: the strip shows your chosen Strange counter.
	[
		"Strange Counter",
		null,
		"Shows your chosen Strange counter.",
		metal(3 * REFINED),
		"strange",
	],
	[
		"Time Card",
		null,
		"A punched Mann Co. time card. Yours for good.",
		earned("Daily duty, a full 30-day card", grant("nameplate-time-card")),
		"unique",
	],
	// Community goals: the hardest hitters on a community boss.
	[
		"Lump of Coal",
		null,
		"For the 25 mercs who hit Saint Nickel hardest.",
		earned(
			"Top 25 on Saint Nickel, the Smissmas 2026 community boss",
			grant("nameplate-lump-of-coal")
		),
		"genuine",
	],
	[
		"Most Wanted",
		null,
		"Gray Mann keeps a list. You are at the top of it.",
		earned("Top 25 on a season community boss", grant("nameplate-most-wanted")),
		"unique",
	],
];

export const nameplates: CosmeticItem[] = NAMEPLATES.map(
	([name, effect, blurb, source, quality]) => ({
		blurb,
		id: `nameplate-${kebab(name)}`,
		kind: "nameplate",
		name,
		quality,
		source,
		...(effect ? { effect } : {}),
	})
);

// Banners -------------------------------------------------------------------

const MAP_BANNERS: [string, string][] = [
	["Coal Town", "mvm_coaltown"],
	["Decoy", "mvm_decoy"],
	["Mannworks", "mvm_mannworks"],
	["Bigrock", "mvm_bigrock"],
	["Mannhattan", "mvm_mannhattan"],
	["Rottenburg", "mvm_rottenburg"],
	["Ghost Town", "mvm_ghost_town"],
];

export const banners: CosmeticItem[] = [
	{
		blurb: `${LAUNCH_PASS} banner, free track.`,
		id: "banner-foundry-route",
		image: "/assets/maps/cp_foundry.png",
		kind: "banner",
		name: "Foundry Route",
		quality: "unique",
		season: "season-0",
		source: earned(`${LAUNCH_PASS}, free track`, {
			pass: "season-0-free",
			type: "pass",
		}),
	},
	{
		blurb: `${LAUNCH_PASS} banner, premium track.`,
		id: "banner-invasion-route",
		image: "/assets/update/hero.webp",
		kind: "banner",
		name: "Invasion Route",
		quality: "unique",
		season: "season-0",
		source: earned(`${LAUNCH_PASS}, premium track`, {
			pass: "season-0-premium",
			type: "pass",
		}),
	},
	{
		blurb: "The recruitment poster across the top of your profile.",
		id: "banner-recruitment-poster",
		kind: "banner",
		name: "Recruitment Poster",
		quality: "genuine",
		season: "season-0",
		source: earned("Bring in 5 friends on the recruitment drive", {
			reward: "poster-banner",
			type: "recruitDrive",
		}),
	},
	{
		blurb:
			"Saint Nickel's sack, emptied: the community finished it with room to spare.",
		id: "banner-empty-sack",
		kind: "banner",
		name: "Empty Sack",
		quality: "genuine",
		season: SMISSMAS_SEASON_ID,
		source: earned(
			"Finish Saint Nickel with 25,000 overkill",
			grant("banner-empty-sack")
		),
	},
	{
		blurb:
			"What was left of a season community boss after the community was done.",
		id: "banner-scrap-heap",
		kind: "banner",
		name: "Scrap Heap",
		quality: "unique",
		source: earned(
			"Finish a season community boss with overkill to spare",
			grant("banner-scrap-heap")
		),
	},
	...MAP_BANNERS.map(
		([name, mapId]): CosmeticItem => ({
			blurb: `A postcard from ${name}. Free for the map you have cleared most.`,
			id: `banner-${mapId.replace(/^mvm_/, "").replace(/_/g, "-")}`,
			image: `/assets/maps/${mapId}.png`,
			kind: "banner",
			name: `${name} Postcard`,
			quality: "unique",
			source: metal(2 * REFINED),
		})
	),
];
