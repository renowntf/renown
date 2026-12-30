// The rest of the catalog: noisemakers, poses and their animations, models,
// useful items, Strange counters and voice line stickers.

import {
	bars,
	BUSTER_MEDAL,
	earned,
	free,
	ICONS,
	kebab,
	MASTERY_CLASSES,
	TANK_MEDAL,
} from "./builders";
import type { CosmeticItem, CosmeticSource } from "./types";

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

// None has a `sound` yet, so none is sold or traded (silentNoisemaker). The
// price is the one each has again once it gets its sound.
export const noisemakers: CosmeticItem[] = NOISEMAKERS.map((name) => ({
	blurb: "TF2's own noise maker, for your Loadout. It makes no sound yet.",
	id: `noisemaker-${kebab(name)}`,
	image: `${ICONS}/noisemakers/${kebab(name)}.webp`,
	kind: "noisemaker",
	name: `Noise Maker: ${name}`,
	quality: "unique",
	source: bars(9),
}));

const POSES: [string, string, number][] = [
	["Loadout Idle", "Your class's own loadout-screen stance.", 0],
	["Victory", "Your class's weapon taunt, one per class and slot.", 18],
	["Schadenfreude", "The all-class laugh.", 18],
	["High Five", "The all-class high five.", 18],
	["Rock, Paper, Scissors", "The winning throw.", 27],
	["Flippin' Awesome", "Mid-flip.", 27],
	["Square Dance", "Mid-step.", 27],
];

export const poses: CosmeticItem[] = POSES.map(([name, blurb, price]) => ({
	blurb,
	id: `pose-${kebab(name)}`,
	kind: "pose",
	name,
	quality: "unique",
	source: price === 0 ? free : bars(price),
}));

/** Animated poses: an upgrade costs as much again as its pose. */
export const animatedPoses: CosmeticItem[] = POSES.map(([name, , price]) => ({
	blurb:
		price === 0
			? "Your loadout stance, playing as a loop. Free from season level 50."
			: `${name}, playing as a loop on your profile and in the lobby.`,
	group: "animation",
	id: `pose-${kebab(name)}-animated`,
	kind: "useful",
	name: `${name} (animated)`,
	quality: "unique",
	requires: `pose-${kebab(name)}`,
	source:
		price === 0
			? earned("Reach season level 50", { level: 50, type: "seasonLevel" })
			: bars(price),
}));

// Models --------------------------------------------------------------------

export const models: CosmeticItem[] = [
	{
		blurb: "Any of the nine classes, as yourself.",
		classes: [],
		group: "mercenary",
		id: "model-mercenary",
		kind: "model",
		name: "Your Mercenary",
		quality: "unique",
		source: free,
	},
	...MASTERY_CLASSES.map(
		([classId, label]): CosmeticItem => ({
			blurb: `The MvM robot ${label}.`,
			classes: [classId],
			group: "robot",
			id: `model-robot-${classId}`,
			kind: "model",
			name: `Robot ${label}`,
			quality: "unique",
			source: bars(27),
		})
	),
	...MASTERY_CLASSES.map(
		([classId, label]): CosmeticItem => ({
			blurb: `The giant robot ${label}, twice the size on the card.`,
			classes: [classId],
			group: "giant",
			id: `model-giant-${classId}`,
			kind: "model",
			name: `Giant ${label}`,
			quality: "unique",
			source: bars(54),
		})
	),
	{
		blurb: "The little robot from the robot factory.",
		classes: [],
		group: "robot",
		id: "model-worker-bot",
		kind: "model",
		name: "Mann Co. Worker Bot",
		quality: "unique",
		source: bars(18),
	},
	{
		blurb: "Walks, beeps, and blows up when you click it.",
		classes: [],
		group: "robot",
		id: "model-sentry-buster",
		kind: "model",
		name: "Sentry Buster",
		quality: "strange",
		source: earned("Buster Control medal", BUSTER_MEDAL),
	},
	{
		blurb: "The MvM tank, tracks turning.",
		classes: [],
		group: "robot",
		id: "model-tank",
		kind: "model",
		name: "Tank",
		quality: "strange",
		source: earned("Tank Buster medal", TANK_MEDAL),
	},
];

// Useful items, Strange counters, voice line stickers ----------------------

const USEFUL: [string, string, CosmeticSource, boolean][] = [
	["Name Tag", "Set the display name shown on Renown.", bars(18), false],
	["Description Tag", "A one-line bio on your profile card.", bars(9), false],
	[
		"Contract Reroll",
		"Swap one open daily contract for another.",
		bars(3),
		true,
	],
	[
		"Squad Banner",
		"Plant it in the lobby: the whole squad earns +10% bars for one run.",
		bars(9),
		true,
	],
	["Gift Wrap", "Send one owned catalog item to a squadmate.", bars(6), true],
	["Paint Remover", "Return a hat or name to its normal colour.", free, false],
];

export const useful: CosmeticItem[] = USEFUL.map(
	([name, blurb, source, consumable]) => ({
		blurb,
		group: "tool",
		id: `useful-${kebab(name)}`,
		kind: "useful",
		name,
		quality: "unique",
		source,
		...(consumable ? { consumable: true } : {}),
	})
);

const COUNTERS: [string, string][] = [
	["Tanks Destroyed", "tanksDestroyed"],
	["Giants Destroyed", "giantsKilled"],
	["Sentry Busters Destroyed", "sentryBustersDestroyed"],
	["Robots Headshot", "headshots"],
	["Backstabs", "backstabs"],
	["Healing Done", "healing"],
	["Revives", "revives"],
	["Credits Collected", "creditsCollected"],
	["Extractions", "extractions"],
	["Waves Cleared", "wavesCleared"],
];

export const counters: CosmeticItem[] = COUNTERS.map(([name, stat]) => ({
	blurb:
		"A Strange Part: one live stat on your card and nameplate (3 on display).",
	group: "counter",
	id: `counter-${kebab(name)}`,
	kind: "useful",
	name: `Strange Part: ${name}`,
	quality: "strange",
	source: bars(9),
	stat,
}));

const STICKERS: [string, boolean][] = [
	["Thanks!", true],
	["Nice shot!", true],
	["Medic!", true],
	["Incoming!", false],
	["Battle cry", false],
];

export const stickers: CosmeticItem[] = STICKERS.map(([name, isFree]) => ({
	blurb: "A quick voice line reaction for the lobby and squad chat.",
	group: "sticker",
	id: `sticker-${kebab(name)}`,
	kind: "useful",
	name: `Voice line: ${name}`,
	quality: "unique",
	source: isFree ? free : bars(3),
}));
