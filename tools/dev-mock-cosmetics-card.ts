// The card's cosmetics in the cosmetics mock (see dev-mock-cosmetics.ts):
// frames, avatar backgrounds, unusual effects, profile effects, nameplates,
// banners, noise makers and poses. EXAMPLE DATA ONLY.

import type {
	BackdropId,
	CosmeticItem,
	CosmeticQuality,
	FrameId,
	NameplateId,
	ProfileEffectId,
	UnusualEffectId,
} from "../apps/web/src/components/cosmetics/types";
import {
	bars,
	catalogWords,
	earned,
	free,
	ICONS,
	kebab,
} from "./dev-mock-cosmetics-source";
import { SMISSMAS_SEASON_ID } from "./dev-mock-cosmetics-wearables";

// Frames --------------------------------------------------------------------

const FRAMES: [
	FrameId,
	string,
	string,
	CosmeticQuality,
	ReturnType<typeof bars> | ReturnType<typeof earned> | typeof free,
][] = [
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
		bars(18),
	],
	[
		"stamp",
		"Mann Co. Stamp",
		"A perforated postage-stamp edge.",
		"unique",
		bars(18),
	],
	["blueprint", "Blueprint", "BLU engineering paper.", "unique", bars(18)],
	["red-dossier", "RED Dossier", "A red folder tab.", "unique", bars(18)],
	[
		"australium",
		"Australium",
		"Solid gold. Never sold.",
		"strange",
		earned("Season finisher medal"),
	],
	[
		"merasmus",
		"Merasmus' Ring",
		"A green arcane circle.",
		"haunted",
		earned("The Scream Fortress pass"),
	],
];

export const frames: CosmeticItem[] = FRAMES.map(
	([effect, name, blurb, quality, source]) => ({
		blurb,
		effect,
		id: `frame-${effect}`,
		kind: "frame",
		name,
		quality,
		source,
	})
);

// Avatar backgrounds ---------------------------------------------------------

const BACKDROPS: [
	BackdropId,
	string,
	string,
	CosmeticQuality,
	ReturnType<typeof bars> | ReturnType<typeof earned> | typeof free,
	string?,
][] = [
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
		bars(9),
	],
	[
		"blu-rays",
		"BLU Rays",
		"The same burst in Builders League blue.",
		"unique",
		bars(9),
	],
	[
		"blueprint",
		"Blueprint",
		"A sheet of BLU engineering paper.",
		"unique",
		bars(18),
	],
	[
		"crate",
		"Supply Crate",
		"The side of a Mann Co. supply crate.",
		"unique",
		bars(18),
	],
	[
		"wrapping-paper",
		"Wrapping Paper",
		"Smissmas paper, torn off a present.",
		"genuine",
		earned("Smissmas event"),
		SMISSMAS_SEASON_ID,
	],
	[
		"ectoplasm",
		"Ectoplasm",
		"It glows. It drifts. Do not touch it.",
		"haunted",
		earned("Scream Fortress"),
	],
	[
		"australium",
		"Australium",
		"A solid gold plate. Never sold.",
		"strange",
		earned("Tour of Duty coin, Australium tier"),
	],
];

export const backdrops: CosmeticItem[] = BACKDROPS.map(
	([effect, name, blurb, quality, source, season]) => ({
		blurb,
		effect,
		id: `backdrop-${effect}`,
		kind: "backdrop",
		name,
		quality,
		source,
		...(season ? { season } : {}),
	})
);

// Unusual effects -----------------------------------------------------------

/** Twelve effects; the six drawn ones are their own look, the rest borrow
 * the nearest drawn one until they get their own. */
const UNUSUALS: [string, UnusualEffectId, string][] = [
	["Burning Flames", "burning-flames", "Clear an Elite Ops mission at 5 stars"],
	[
		"Scorching Flames",
		"scorching-flames",
		"Finish every Elite Ops contract in a season",
	],
	["Circling TF Logo", "circling-tf-logo", "Reach season level 100"],
	["Sunbeams", "sunbeams", "Bank 10 extraction hauls at 100%"],
	["Green Energy", "green-energy", "Destroy 100 Sentry Busters (career)"],
	["Purple Energy", "purple-energy", "Reach career level 150"],
	["Nuts n' Bolts", "circling-tf-logo", "Destroy 500 robot buildings"],
	["Orbiting Planets", "circling-tf-logo", "Clear every stock map once"],
	["Haunted Ghosts", "green-energy", "Scream Fortress top contract"],
	[
		"Stormy Storm",
		"purple-energy",
		"Win a wave with your whole squad down but you",
	],
	["Smoking", "burning-flames", "Top the damage board in a full 10-merc run"],
	["Massed Flies", "circling-tf-logo", "Get revived 100 times"],
];

export const unusuals: CosmeticItem[] = UNUSUALS.map(([name, effect, how]) => ({
	blurb: "Plays behind your hat, on the site and in the server. Never sold.",
	effect,
	id: `unusual-${kebab(name)}`,
	kind: "unusual",
	name,
	quality: "unusual",
	source: earned(how),
}));

// Profile effects -----------------------------------------------------------

const PROFILE_EFFECTS: [
	ProfileEffectId,
	string,
	string,
	CosmeticQuality,
	ReturnType<typeof bars> | ReturnType<typeof earned>,
][] = [
	[
		"robot-invasion",
		"Robot Invasion",
		"Robot silhouettes march across the card.",
		"unique",
		bars(27),
	],
	[
		"money-rain",
		"Money Rain",
		"MvM credit bundles fall and bounce.",
		"unique",
		bars(27),
	],
	[
		"mann-co-stamp",
		"Mann Co. Stamp",
		"A big APPROVED stamp slams down.",
		"unique",
		bars(18),
	],
	[
		"upgrade-station",
		"Upgrade Station",
		"Blue upgrade sparks rise from the bottom.",
		"unique",
		bars(27),
	],
	[
		"tank-wreck",
		"Tank Wreck",
		"A tank rolls through and explodes.",
		"unique",
		earned("Tank Buster medal"),
	],
	[
		"smissmas-snow",
		"Smissmas Snow",
		"Snow and drifting presents.",
		"genuine",
		earned("The Smissmas pass"),
	],
	[
		"scream-fortress-fog",
		"Scream Fortress Fog",
		"Low fog with ghosts.",
		"haunted",
		earned("The Scream Fortress pass"),
	],
	[
		"australium-rain",
		"Australium Rain",
		"Gold bars fall.",
		"strange",
		earned("Season finisher medal"),
	],
];

export const profileEffects: CosmeticItem[] = PROFILE_EFFECTS.map(
	([effect, name, blurb, quality, source]) => ({
		blurb,
		effect,
		id: `effect-${effect}`,
		kind: "profileEffect",
		name,
		quality,
		source,
	})
);

// Nameplates ----------------------------------------------------------------

const NAMEPLATES: [
	string,
	NameplateId | null,
	string,
	ReturnType<typeof bars> | ReturnType<typeof earned>,
	CosmeticQuality,
][] = [
	["Hazard Stripe", "hazard", "Hazard tape at both ends.", bars(9), "unique"],
	["Mann Co. Paper", "mann-paper", "Company letterhead.", bars(9), "unique"],
	["Blueprint", "blueprint", "BLU engineering paper.", bars(18), "unique"],
	[
		"RED Dossier",
		"red-dossier",
		"A red folder with a tab.",
		bars(18),
		"unique",
	],
	["Gravel Pit", "gravel", "Crushed stone from Gravel Pit.", bars(9), "unique"],
	[
		"Saxxy Gold",
		"saxxy",
		"Gold, as the statuette.",
		earned("Top 10 of a season leaderboard"),
		"strange",
	],
	// Not drawn yet: the strip shows your chosen Strange counter.
	[
		"Strange Counter",
		null,
		"Shows your chosen Strange counter.",
		bars(27),
		"strange",
	],
];

// Class mastery's final rewards (game-data cosmetics/card.ts).
const MASTERY_PLATES: [NameplateId, string, string][] = [
	["scout-master", "Scout Master Plate", "Scout mastery, Rank V"],
	["soldier-master", "Soldier Master Plate", "Soldier mastery, Rank V"],
	["pyro-master", "Pyro Master Plate", "Pyro mastery, Rank V"],
	["demoman-master", "Demoman Master Plate", "Demoman mastery, Rank V"],
	["heavy-master", "Heavy Master Plate", "Heavy mastery, Rank V"],
	["engineer-master", "Engineer Master Plate", "Engineer mastery, Rank V"],
	["medic-master", "Medic Master Plate", "Medic mastery, Rank V"],
	["sniper-master", "Sniper Master Plate", "Sniper mastery, Rank V"],
	["spy-master", "Spy Master Plate", "Spy mastery, Rank V"],
	["grand-mercenary", "Grand Mercenary Plate", "Master all nine classes"],
];

export const nameplates: CosmeticItem[] = [
	...NAMEPLATES.map(
		([name, effect, blurb, source, quality]): CosmeticItem => ({
			blurb,
			id: `nameplate-${kebab(name)}`,
			kind: "nameplate",
			name,
			quality,
			source,
			...(effect ? { effect } : {}),
		})
	),
	...MASTERY_PLATES.map(
		([effect, name, how]): CosmeticItem => ({
			blurb: "Class mastery's final reward, with the title.",
			effect,
			id: `nameplate-${effect}`,
			kind: "nameplate",
			name,
			quality: "unique",
			source: earned(how),
		})
	),
];

// Banners -------------------------------------------------------------------

const MAP_BANNERS: [string, string][] = [
	["Coal Town", "mvm_coaltown"],
	["Decoy", "mvm_decoy"],
	["Mannworks", "mvm_mannworks"],
	["BigRock", "mvm_bigrock"],
	["Mannhattan", "mvm_mannhattan"],
	["Rottenburg", "mvm_rottenburg"],
	["Ghost Town", "mvm_ghost_town"],
];

/** The launch pass banners, in game-data's words. */
const FOUNDRY_ROUTE = catalogWords("banner-foundry-route");
const INVASION_ROUTE = catalogWords("banner-invasion-route");

export const banners: CosmeticItem[] = [
	{
		blurb: FOUNDRY_ROUTE.blurb,
		id: "banner-foundry-route",
		image: "/assets/maps/cp_foundry.png",
		kind: "banner",
		name: "Foundry Route",
		quality: "unique",
		season: "season-0",
		source: earned(FOUNDRY_ROUTE.how),
	},
	{
		blurb: INVASION_ROUTE.blurb,
		id: "banner-invasion-route",
		image: "/assets/update/hero.webp",
		kind: "banner",
		name: "Invasion Route",
		quality: "unique",
		season: "season-0",
		source: earned(INVASION_ROUTE.how),
	},
	...MAP_BANNERS.map(
		([name, mapId]): CosmeticItem => ({
			blurb: `A postcard from ${name}. Free for the map you have cleared most.`,
			id: `banner-${mapId.replace(/^mvm_/, "").replace(/_/g, "-")}`,
			image: `/assets/maps/${mapId}.png`,
			kind: "banner",
			name: `${name} Postcard`,
			quality: "unique",
			source: bars(18),
		})
	),
];

// Noisemakers and poses -----------------------------------------------------

const NOISEMAKERS = [
	"Black Cat",
	"Gremlin",
	"Werewolf",
	"Witch",
	"Banshee",
	"Crazy Laugh",
	"Stabby",
	"Bell",
	"Gong",
	"Koto",
	"Fireworks",
];

export const noisemakers: CosmeticItem[] = NOISEMAKERS.map((name) => ({
	blurb: "TF2's own noise maker, for your Loadout. It makes no sound yet.",
	id: `noisemaker-${kebab(name)}`,
	image: `${ICONS}/noisemakers/${kebab(name)}.webp`,
	kind: "noisemaker",
	name: `Noise Maker: ${name}`,
	quality: "unique",
	source: bars(9),
}));

const POSES: [string, string, ReturnType<typeof bars> | typeof free][] = [
	["Loadout Idle", "Your class's own loadout-screen stance.", free],
	["Victory", "Your class's weapon taunt, one per class and slot.", bars(18)],
	["Schadenfreude", "The all-class laugh.", bars(18)],
	["High Five", "The all-class high five.", bars(18)],
	["Rock, Paper, Scissors", "The winning throw.", bars(27)],
	["Flippin' Awesome", "Mid-flip.", bars(27)],
	["Square Dance", "Mid-step.", bars(27)],
];

export const poses: CosmeticItem[] = POSES.map(([name, blurb, source]) => ({
	blurb,
	id: `pose-${kebab(name)}`,
	kind: "pose",
	name,
	quality: "unique",
	source,
}));
