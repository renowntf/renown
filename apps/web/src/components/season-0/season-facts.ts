// The words and numbers of the season update page: the medals and spells
// it shows, Renown against stock MvM (the cards and the full table), the
// parts in the nav, the headline numbers and the playlist photos.

import { MVM_MISSIONS, PLAYLISTS, SEASON_CONTRACTS } from "@renown/game-data";

import { capitalized, PLAYLIST_COUNT_WORD } from "@/lib/site";
import type { NavPart } from "./part-nav";

const MEDAL_NAMES = [
	["killfeed-regular", "Killfeed Regular"],
	["giant-slayer", "Giant Slayer"],
	["tank-buster", "Tank Buster"],
	["nest-breaker", "Nest Breaker"],
	["buster-control", "Buster Control"],
	["hatch-guardian", "Hatch Guardian"],
	["field-medic", "Field Medic"],
	["heavy-hitter", "Heavy Hitter"],
	["boss-breaker", "Boss Breaker"],
	["clean-sightlines", "Clean Sightlines"],
	["backstab-bulletin", "Backstab Bulletin"],
	["hold-the-line", "Hold the Line"],
	["credit-runner", "Credit Runner"],
	["team-player", "Team Player"],
	["rough-day", "Rough Day"],
	["engineer-shift", "Engineer Shift"],
	["wave-sweep", "Wave Sweep"],
	["season-finisher", "Season Finisher"],
] as const;

/** The task of the season contract that pays a medal ("Help destroy 6
 * Tanks"), as the contract itself says it: the medal file is its badge. */
function medalTask(medalId: string): string {
	const contract = SEASON_CONTRACTS.find(
		(entry) => entry.badge.toLowerCase().replaceAll(" ", "-") === medalId
	);
	if (!contract) {
		throw new Error(`No season contract pays the ${medalId} medal`);
	}
	return contract.description;
}

/** Each season medal: its file, its name and the task that earns it. */
export const MEDALS = MEDAL_NAMES.map(
	([id, name]) => [id, name, medalTask(id)] as const
);

export const SPELLS = [
	["fireball", "Fireball"],
	["bats", "Bats"],
	["healing-aura", "Healing Aura"],
	["meteor-shower", "Meteor Shower"],
	["teleport", "Teleport"],
	["invisibility", "Invisibility"],
	["plague", "Plague"],
	["skeleton-horde", "Skeleton Horde"],
] as const;

/**
 * Renown against stock Mann vs. Machine, line by line. Only what the game does
 * today (checked against the plugin's defaults); later features stay out.
 */
export const VERSUS: readonly (readonly [string, string, string])[] = [
	["The team", "6 mercs", "Up to 10 mercs on one team"],
	[
		"How it looks",
		"First person",
		"An over-the-shoulder third-person view, so you see your merc and the swarm around you",
	],
	[
		"Going down",
		"Wait out the respawn timer",
		"Teammates stand on your grave to bring you back. Two helpers do it faster",
	],
	[
		"The robots",
		"The same wave, the same spawn, every time",
		"Dropped in away from the robot spawn. In Expeditions some arrive Overcharged, Megacharged or Chaos: bigger, tougher and harder hitting, with better loot",
	],
	[
		"Credits",
		"Spent on upgrades, gone when the mission ends",
		"Still spent on upgrades, and every credit you pick up is also XP. Living teammates get a share too",
	],
	[
		"Upgrades",
		"Stock Upgrade Station limits",
		"Tokens that robots drop push the limits further, and they stay with you",
	],
	["Spells", "Halloween events only", "A spell book on every map, all year"],
	[
		"Ways to play",
		"One mission, start to finish",
		`${capitalized(PLAYLIST_COUNT_WORD)} playlists: full Missions, endless Expeditions, 10-minute Blitz, Elite Ops with modifiers, the timed Raid and Escort, Invasion on the robot side and the roguelike Gauntlet`,
	],
	[
		"What a win is worth",
		"Boot Camp gives nothing; Mann Up loot needs a paid ticket",
		"Season and career levels, contracts that pay medals, up to five stars per clear",
	],
	[
		"The price",
		"Mann Up tickets cost money",
		"Free, and nothing in Renown is for sale",
	],
];

/**
 * The headline changes against stock MvM, each with a picture, for the cards
 * at the top. The full line-by-line table (VERSUS) sits folded under them.
 */
export const CHANGES: readonly {
	art: ChangeArtId;
	line: string;
	stock: string;
	title: string;
}[] = [
	{
		art: "team",
		line: "Bring the whole crew: up to ten mercs on one team.",
		stock: "6 mercs",
		title: "Ten mercs, not six",
	},
	{
		art: "camera",
		line: "An over-the-shoulder view shows your merc and the swarm around you.",
		stock: "First person",
		title: "See your merc",
	},
	{
		art: "grave",
		line: "Stand on a fallen teammate's grave to bring them back. Two helpers are faster.",
		stock: "Wait out the respawn",
		title: "Revive at the grave",
	},
	{
		art: "robots",
		line: "In Expeditions some robots arrive Overcharged, Megacharged or Chaos: bigger, tougher, harder hitting.",
		stock: "Same wave, same spawn",
		title: "Charged robots",
	},
	{
		art: "credits",
		line: "Still spent on upgrades, and every credit you grab also counts toward your level.",
		stock: "Gone after the mission",
		title: "Credits are XP",
	},
	{
		art: "tokens",
		line: "Tokens from robots push the Upgrade Station past its limits, for good.",
		stock: "Stock upgrade limits",
		title: "Upgrades past the cap",
	},
	{
		art: "spells",
		line: "A spell book on every map, all year. Equip one at a time.",
		stock: "Halloween only",
		title: "Spells all year",
	},
	{
		art: "free",
		line: "Every medal and title is earned in a match. Nobody can buy what you have.",
		stock: "Paid Mann Up tickets",
		title: "Free, nothing for sale",
	},
];

export type ChangeArtId =
	| "camera"
	| "credits"
	| "free"
	| "grave"
	| "robots"
	| "spells"
	| "team"
	| "tokens";

export const SAME = [
	"Valve's MvM maps and wave files",
	"The robots you know, Tanks and Sentry Busters included",
	"The Upgrade Station and canteens",
	"The TF2 you already have, nothing to install",
];

export const NAV_PARTS: readonly NavPart[] = [
	{ id: "versus", label: "vs. MvM", number: 0 },
	{ id: "playlists", label: "Playlists", number: 1 },
	{ id: "squad", label: "Squads", number: 2 },
	{ id: "contracts", label: "Medals", number: 3 },
	{ id: "map", label: "The map", number: 4 },
	{ id: "extraction", label: "Extraction", number: 5 },
	{ id: "loadout", label: "Loadout", number: 6 },
	{ id: "debrief", label: "Loot", number: 7 },
	{ id: "book", label: "Collecting", number: 8 },
	{ id: "earned", label: "Metal", number: 9 },
	{ id: "community", label: "Community", number: 10 },
];

const MISSION_MAPS = new Set(MVM_MISSIONS.map((mission) => mission.mapId)).size;

// Counted from the game data where it can be: playlists and missions.
export const NUMBERS: readonly (readonly [string, string, string])[] = [
	[String(PLAYLISTS.length), "Playlists", "on one schedule"],
	[String(MVM_MISSIONS.length), "Missions", `on ${MISSION_MAPS} maps`],
	[String(MEDALS.length), "Medals", "hand painted"],
	[String(SPELLS.length), "Spells", "in books on every map"],
	["48", "Tokens", "four tiers deep"],
	["87", "Mounts", "in the Collector's Book"],
];

const PLAYLIST_PHOTOS: Readonly<Record<string, string>> = {
	blitz: "/assets/maps/mvm_bigrock.png",
	elite: "/assets/maps/mvm_mannhattan.png",
	escort: "/assets/maps/mvm_ghost_town.png",
	expeditions: "/assets/maps/mvm_rottenburg.png",
	gauntlet: "/assets/maps/mvm_bigrock.png",
	invasion: "/assets/maps/mvm_mannworks.png",
	missions: "/assets/maps/mvm_coaltown.png",
	raid: "/assets/maps/mvm_decoy.png",
};

/** The photo for a playlist's card: its map, or Mann Co.'s yard. */
export function playlistPhoto(id: string): string {
	return PLAYLIST_PHOTOS[id] ?? "/assets/maps/mvm_mannworks.png";
}
