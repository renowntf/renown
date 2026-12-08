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
	catalogWords,
	earned,
	free,
	ICONS,
	kebab,
	metal,
	REFINED,
} from "./dev-mock-cosmetics-source";
import { SMISSMAS_SEASON_ID } from "./dev-mock-cosmetics-wearables";

// Frames --------------------------------------------------------------------

const FRAMES: [
	FrameId,
	string,
	string,
	CosmeticQuality,
	ReturnType<typeof metal> | ReturnType<typeof earned> | typeof free,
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
		earned("Season finisher medal"),
	],
	[
		"merasmus",
		"Merasmus' Ring",
		"A green arcane circle.",
		"haunted",
		earned("Scream Fortress"),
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
	ReturnType<typeof metal> | ReturnType<typeof earned> | typeof free,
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
	ReturnType<typeof metal> | ReturnType<typeof earned>,
][] = [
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
		earned("Tank Buster medal"),
	],
	[
		"smissmas-snow",
		"Smissmas Snow",
		"Snow and drifting presents.",
		"genuine",
		earned("Winter event"),
	],
	[
		"scream-fortress-fog",
		"Scream Fortress Fog",
		"Low fog with ghosts.",
		"haunted",
		earned("Halloween event"),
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
	ReturnType<typeof metal> | ReturnType<typeof earned>,
	CosmeticQuality,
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
		earned("Top 10 of a season leaderboard"),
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
			source: metal(2 * REFINED),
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
	blurb: "Plays for your squad when you join the queue and the server.",
	id: `noisemaker-${kebab(name)}`,
	image: `${ICONS}/noisemakers/${kebab(name)}.webp`,
	kind: "noisemaker",
	name: `Noise Maker: ${name}`,
	quality: "unique",
	source: metal(REFINED),
}));

const POSES: [string, string, ReturnType<typeof metal> | typeof free][] = [
	["Loadout Idle", "Your class's own loadout-screen stance.", free],
	[
		"Victory",
		"Your class's weapon taunt, one per class and slot.",
		metal(2 * REFINED),
	],
	["Schadenfreude", "The all-class laugh.", metal(2 * REFINED)],
	["High Five", "The all-class high five.", metal(2 * REFINED)],
	["Rock, Paper, Scissors", "The winning throw.", metal(3 * REFINED)],
	["Flippin' Awesome", "Mid-flip.", metal(3 * REFINED)],
	["Square Dance", "Mid-step.", metal(3 * REFINED)],
];

export const poses: CosmeticItem[] = POSES.map(([name, blurb, source]) => ({
	blurb,
	id: `pose-${kebab(name)}`,
	kind: "pose",
	name,
	quality: "unique",
	source,
}));
