// The event season pass themes: Scream Fortress (October) and Smissmas
// (December). Data only; season-pass-build.ts lays them on the levels.

import { type ItemSpec, type ThemeSpec, tf2 } from "./season-pass-theme-spec";
import {
	SANTA_HAT,
	SMISSMAS_REWARDS,
	SMISSMAS_SEASON_NAME,
	SMISSMAS_TAGLINE,
} from "./smissmas";

export const SCREAM_FORTRESS: ThemeSpec = {
	art: {
		background: "/assets/tf2/background-halloween.jpg",
		character: "/assets/tf2/character-zombie-heavy.png",
	},
	emotes: [
		"Boo!",
		"Spooked",
		"Trick or Treat",
		"Bone Chilling",
		"Midnight Snack",
	],
	extras: [
		{
			key: "sheen-villainous-violet",
			kind: "sheen",
			label: "Villainous Violet",
			origin: tf2,
		},
		{
			cosmeticId: "noisemaker-witch",
			key: "noisemaker-witch",
			kind: "noisemaker",
			label: "Witch",
			origin: tf2,
		},
		{
			key: "nameplate-coffin-lid",
			kind: "nameplate",
			label: "Coffin Lid",
			look: "coffin-lid",
		},
		{
			cosmeticId: "pose-schadenfreude",
			key: "pose-schadenfreude",
			kind: "pose",
			label: "Schadenfreude",
			origin: tf2,
		},
		{
			key: "sheen-agonizing-emerald",
			kind: "sheen",
			label: "Agonizing Emerald",
			origin: tf2,
		},
	],
	headline: [
		{
			cosmeticId: "effect-scream-fortress-fog",
			detail: "Low fog rolls across your card and a ghost drifts through it.",
			key: "effect-scream-fortress-fog",
			kind: "profileEffect",
			label: "Scream Fortress Fog",
			look: "scream-fortress-fog",
		},
		{
			detail: "A carved pumpkin ring with a candle flickering inside.",
			key: "frame-jack-o-lantern",
			kind: "frame",
			label: "Jack-o'-Lantern",
			look: "jack-o-lantern",
		},
		{
			colors: ["#38f3ab", "#1e5c45"],
			detail: "A ghostly green name paint for your profile and the live board.",
			key: "paint-ectoplasm",
			kind: "paint",
			label: "Ectoplasm",
			origin: "renown",
		},
	],
	milestones: [
		{
			detail: "A profile banner: the Foundry under a green moon.",
			image: "/assets/art/season-pass/banner-haunted-foundry.webp",
			key: "banner-haunted-foundry",
			kind: "banner",
			label: "Haunted Foundry",
		},
		{
			classes: [],
			image:
				"/assets/renown/tf/icons/backpack/player/items/all_class/all_domination.webp",
			key: "hat-ghastly-gibus",
			kind: "hat",
			label: "Ghastly Gibus",
			origin: tf2,
		},
		{
			cosmeticId: "frame-merasmus",
			key: "frame-merasmus",
			kind: "frame",
			label: "Merasmus' Ring",
			look: "merasmus",
		},
		{
			colors: ["#51384a"],
			cosmeticId: "paint-noble-hatters-violet",
			key: "paint-noble-hatters-violet",
			kind: "paint",
			label: "Noble Hatter's Violet",
			origin: tf2,
		},
	],
	name: "Scream Fortress",
	premium: [
		{ key: "banner-moonrise", kind: "banner", label: "Manor Moonrise" },
		{ key: "nameplate-candle-wax", kind: "nameplate", label: "Candle Wax" },
		{ key: "emote-hollow-grin", kind: "emote", label: "Hollow Grin" },
		{ key: "frame-bone-wreath", kind: "frame", label: "Bone Wreath" },
		{ key: "banner-graveyard-shift", kind: "banner", label: "Graveyard Shift" },
		{ key: "nameplate-cobweb", kind: "nameplate", label: "Cobweb" },
		{ key: "emote-cackle", kind: "emote", label: "Cackle" },
		{ key: "frame-bat-wing", kind: "frame", label: "Bat Wing" },
		{ key: "banner-pumpkin-patch", kind: "banner", label: "Pumpkin Patch" },
		{
			detail: "Small green lights wander across your card and fade out.",
			key: "effect-wisps",
			kind: "profileEffect",
			label: "Will-o'-the-Wisps",
		},
	],
	quality: "haunted",
	stamps: ["Pumpkin", "Tombstone", "Cauldron", "Bat", "Full moon"],
	tagline:
		"The robots came back from the scrap heap. They did not come back alone.",
	titles: [
		"Grave Shift",
		"Pumpkin Patrol",
		"Spell Slinger",
		"Wraith Wrangler",
		"Scream Team",
	],
};

/** The Smissmas contract rewards this pass shares (see smissmas.ts). */
function smissmasItem(id: string): ItemSpec {
	const reward = SMISSMAS_REWARDS.find((entry) => entry.id === id);
	if (!reward) {
		throw new Error(`Smissmas reward ${id} is missing`);
	}
	const hat = reward.kind === "hat";
	return {
		// A hat is for every class (the Santa hat is TF2's all-class B.M.O.C.).
		classes: hat ? [] : undefined,
		colors: reward.colors,
		cosmeticId: reward.id,
		detail: `${reward.detail} Also paid by a Smissmas contract.`,
		image: reward.image,
		key: reward.id,
		kind: reward.kind,
		label: reward.label,
		// The paint, banner and frame are drawn for Renown; a hat is TF2's own.
		origin: hat ? "tf2" : "renown",
	};
}

export const SMISSMAS: ThemeSpec = {
	art: {
		background: "/assets/tf2/background-winter.png",
		character: "/assets/tf2/character-krampus.png",
	},
	emotes: ["Ho Ho Ho", "Snowball!", "Cocoa Break", "Mistletoe", "Unwrapped"],
	extras: [
		{
			key: "sheen-mean-green",
			kind: "sheen",
			label: "Mean Green",
			origin: tf2,
		},
		{
			cosmeticId: "noisemaker-bell",
			key: "noisemaker-bell",
			kind: "noisemaker",
			label: "Bell",
			origin: tf2,
		},
		{
			key: "nameplate-wrapping-paper",
			kind: "nameplate",
			label: "Wrapping Paper",
			look: "wrapping-paper",
		},
		{
			cosmeticId: "pose-high-five",
			key: "pose-high-five",
			kind: "pose",
			label: "High Five",
			origin: tf2,
		},
		{ key: "sheen-hot-rod", kind: "sheen", label: "Hot Rod", origin: tf2 },
	],
	headline: [
		{
			detail:
				"A frame of tinsel and holly, with one bell that rings when you open the card.",
			key: "frame-tinsel-holly",
			kind: "frame",
			label: "Tinsel and Holly",
			look: "tinsel-holly",
		},
		smissmasItem("smissmas-paint-spirit"),
		{
			cosmeticId: "effect-smissmas-snow",
			detail: "Snow falls across your card and presents drift down with it.",
			key: "effect-smissmas-snow",
			kind: "profileEffect",
			label: "Smissmas Snow",
			look: "smissmas-snow",
		},
	],
	milestones: [
		// Level 10 (SANTA_HAT.passLevel): the season's hat comes first, so a
		// merc wears it through December and not from the last week of it.
		smissmasItem(SANTA_HAT.id),
		{
			detail:
				"A profile banner: sleigh tracks through fresh snow up to the hatch.",
			image: "/assets/art/season-pass/banner-sleigh-tracks.webp",
			key: "banner-sleigh-tracks",
			kind: "banner",
			label: "Sleigh Tracks",
		},
		{
			key: "frame-candy-cane",
			kind: "frame",
			label: "Candy Cane",
			look: "candy-cane",
		},
		{
			colors: ["#bcddb3"],
			key: "paint-a-manns-mint",
			kind: "paint",
			label: "A Mann's Mint",
			origin: tf2,
		},
	],
	name: "Smissmas",
	premium: [
		{
			key: "banner-gingerbread",
			kind: "banner",
			label: "Gingerbread Mannworks",
		},
		{ key: "nameplate-peppermint", kind: "nameplate", label: "Peppermint" },
		{ key: "emote-snow-angel", kind: "emote", label: "Snow Angel" },
		{ key: "frame-holly-wreath", kind: "frame", label: "Holly Wreath" },
		{ key: "banner-silent-night", kind: "banner", label: SMISSMAS_SEASON_NAME },
		{ key: "nameplate-ribbon", kind: "nameplate", label: "Ribbon and Bow" },
		{ key: "emote-naughty-or-nice", kind: "emote", label: "Naughty or Nice" },
		{ key: "frame-snow-globe", kind: "frame", label: "Snow Globe" },
		{
			key: "banner-sleigh-rottenburg",
			kind: "banner",
			label: "Sleigh over Rottenburg",
		},
		{
			detail: "Slow green and red bands of light across the top of your card.",
			key: "effect-northern-lights",
			kind: "profileEffect",
			label: "Northern Lights",
		},
	],
	quality: "genuine",
	stamps: [
		"Sleigh bell",
		"Holly",
		"Gingerbread bot",
		"Fruitcake",
		"North star",
	],
	tagline: SMISSMAS_TAGLINE,
	titles: [
		"Snowed In",
		"Gift Giver",
		"Frostbitten",
		"Chimney Sweep",
		"Yule Logger",
	],
};
