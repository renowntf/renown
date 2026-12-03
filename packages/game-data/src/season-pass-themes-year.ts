// The year-round season pass themes: the Foundry (the default) and Summer
// (June to August). Data only; season-pass-build.ts lays them on the levels.

import { type ThemeSpec, tf2 } from "./season-pass-theme-spec";

export const FOUNDRY: ThemeSpec = {
	art: {
		background: "/assets/tf2/background-mvm.png",
		character: "/assets/tf2/character-mvm-heavy.png",
	},
	emotes: [
		"Clocking In",
		"Hard Hat",
		"Bomb Reset!",
		"Credits Here",
		"Overtime",
	],
	extras: [
		{
			key: "sheen-team-shine",
			kind: "sheen",
			label: "Team Shine",
			origin: tf2,
		},
		{ key: "noisemaker-gong", kind: "noisemaker", label: "Gong", origin: tf2 },
		{
			key: "nameplate-gravel",
			kind: "nameplate",
			label: "Gravel Pit",
			look: "gravel",
		},
		{ key: "pose-flip", kind: "pose", label: "Flippin' Awesome", origin: tf2 },
		{ key: "sheen-manndarin", kind: "sheen", label: "Manndarin", origin: tf2 },
	],
	headline: [
		{
			detail: "Robots ride a conveyor across your card and drop off the end.",
			key: "effect-assembly-line",
			kind: "profileEffect",
			label: "Assembly Line",
		},
		{
			detail: "A ring of meshing gears that turn while your card is open.",
			key: "frame-gear-train",
			kind: "frame",
			label: "Gear Train",
		},
		{
			detail: "A title for the merc who worked the whole shift.",
			key: "title-foreman",
			kind: "title",
			label: "Foreman of the Foundry",
		},
	],
	milestones: [
		{
			detail: "A profile banner: the Foundry gate at shift change.",
			key: "banner-foundry-route",
			kind: "banner",
			label: "Foundry Route",
		},
		{
			classes: [],
			key: "hat-mann-co-cap",
			kind: "hat",
			label: "Mann Co. Cap",
			origin: tf2,
		},
		{
			key: "frame-hazard",
			kind: "frame",
			label: "Hazard Stripe",
			look: "hazard",
		},
		{
			colors: ["#cf7336"],
			key: "paint-mann-co-orange",
			kind: "paint",
			label: "Mann Co. Orange",
			origin: tf2,
		},
	],
	name: "The Foundry",
	premium: [
		{ key: "banner-night-gantry", kind: "banner", label: "Night Shift Gantry" },
		{ key: "nameplate-rivet", kind: "nameplate", label: "Rivet Plate" },
		{ key: "emote-wrench-salute", kind: "emote", label: "Wrench Salute" },
		{ key: "frame-riveted-steel", kind: "frame", label: "Riveted Steel" },
		{ key: "banner-foundry-dusk", kind: "banner", label: "Foundry at Dusk" },
		{ key: "nameplate-conveyor", kind: "nameplate", label: "Conveyor Belt" },
		{ key: "emote-overtime-pay", kind: "emote", label: "Overtime Pay" },
		{ key: "frame-cog-ring", kind: "frame", label: "Cog Ring" },
		{ key: "banner-blast-furnace", kind: "banner", label: "Blast Furnace" },
		{
			detail: "Sparks shower off a grinder along the bottom of your card.",
			key: "effect-sparks",
			kind: "profileEffect",
			label: "Sparks off the Line",
		},
	],
	quality: "unique",
	stamps: [
		"Foundry gate",
		"Bomb hatch",
		"Conveyor",
		"Upgrade station",
		"Tank tread",
	],
	tagline:
		"Gray Mann's robots keep rolling off the line. Somebody has to stop them.",
	titles: [
		"Night Shift",
		"Line Inspector",
		"Hatch Warden",
		"Scrap Baron",
		"Foundry Veteran",
	],
};

export const SUMMER: ThemeSpec = {
	art: {
		background: "/assets/tf2/background-summer.png",
		character: "/assets/tf2/character-scout.png",
	},
	emotes: ["Sunscreen", "Cannonball!", "Cool Down", "BBQ Time", "Shades On"],
	extras: [
		{
			key: "sheen-deadly-daffodil",
			kind: "sheen",
			label: "Deadly Daffodil",
			origin: tf2,
		},
		{
			key: "noisemaker-fireworks",
			kind: "noisemaker",
			label: "Fireworks",
			origin: tf2,
		},
		{ key: "nameplate-postcard", kind: "nameplate", label: "Postcard" },
		{
			key: "pose-square-dance",
			kind: "pose",
			label: "Square Dance",
			origin: tf2,
		},
		{ key: "sheen-manndarin", kind: "sheen", label: "Manndarin", origin: tf2 },
	],
	headline: [
		{
			detail: "Fireworks go up behind your name when someone opens your card.",
			key: "effect-summer-fireworks",
			kind: "profileEffect",
			label: "Summer Fireworks",
		},
		{
			detail: "A RED and white life ring around your avatar.",
			key: "frame-life-ring",
			kind: "frame",
			label: "Life Ring",
		},
		{
			detail: "A title for the merc who spent the summer at the hatch.",
			key: "title-guns-out",
			kind: "title",
			label: "Sun's Out, Guns Out",
		},
	],
	milestones: [
		{
			detail: "A profile banner: Coal Town at sunset, robots on the horizon.",
			key: "banner-coaltown-sunset",
			kind: "banner",
			label: "Sunset over Coal Town",
		},
		{
			classes: [],
			key: "hat-towering-pillar",
			kind: "hat",
			label: "Towering Pillar of Hats",
			origin: tf2,
		},
		{ key: "frame-sunburst", kind: "frame", label: "Sunburst" },
		{
			colors: ["#32cd32"],
			key: "paint-defeat-and-lime",
			kind: "paint",
			label: "The Bitter Taste of Defeat and Lime",
			origin: tf2,
		},
	],
	name: "Summer",
	premium: [
		{ key: "banner-boardwalk", kind: "banner", label: "Coal Town Boardwalk" },
		{ key: "nameplate-towel", kind: "nameplate", label: "Striped Towel" },
		{ key: "emote-brain-freeze", kind: "emote", label: "Brain Freeze" },
		{ key: "frame-seashell", kind: "frame", label: "Seashell Ring" },
		{ key: "banner-rooftop-pool", kind: "banner", label: "Rooftop Pool" },
		{ key: "nameplate-sandcastle", kind: "nameplate", label: "Sandcastle" },
		{ key: "emote-flip-flops", kind: "emote", label: "Flip-flops" },
		{ key: "frame-surfboard", kind: "frame", label: "Surfboard" },
		{ key: "banner-bigrock-sunset", kind: "banner", label: "Big Rock Sunset" },
		{
			detail: "The air over your card wobbles in the heat.",
			key: "effect-heat-haze",
			kind: "profileEffect",
			label: "Heat Haze",
		},
	],
	quality: "genuine",
	stamps: ["Sun", "Seashell", "Palm tree", "Ice pop", "Beach ball"],
	tagline: "The robots do not take summers off, so neither do you.",
	titles: [
		"Sunburnt",
		"Beach Patrol",
		"Heatwave",
		"Off the Clock",
		"Summer Shift",
	],
};
