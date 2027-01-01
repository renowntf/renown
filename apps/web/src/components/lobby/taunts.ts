// The taunts of the home lobby: the list, who owns which, the bar of eight
// slots (like TF2's own taunt loadout) and the taunt shop's shelf.
//
// A taunt here is TF2's own animation for the merc's class, taken from the
// game's files into /assets/renown/taunts/<class>/<name>.glb (animation
// only: the lobby model plays it on its own skeleton; whether the weapon
// stays in hand while it plays is squad/taunt-weapons.ts, and a new taunt
// needs its line there). A taunt is listed here
// once it has that file for every class it is for: all nine, or the classes
// it names in `classes` (most of TF2's taunts belong to one class). A merc
// of another class owns and places such a taunt as any other; it only does
// not show on the bar, or play, until the merc is that class.
//
// Each class's weapon taunt is free. Every other taunt is an item of the
// Mann Co. Catalog, kind "taunt", with the id given here ("taunt-conga"),
// bought with Australium bars or earned in play as the Catalog says. A taunt that was
// first sold as a still pose also belongs to whoever owns that pose, and one a
// merc has in their TF2 backpack is theirs here too (game-data
// cosmetics/taunts.ts).
//
// The bar: a merc's taunts stand in its eight slots in the order below,
// until the merc moves one or takes one off. That arrangement is kept on the
// device and by the API (use-taunt-bar.ts).
//
// No markup here, so it can be tested on its own.
//
// The rules live beside this list: the classes a taunt is for
// (taunt-classes.ts), the bar (taunt-bar-slots.ts) and the shop's shelf
// (taunt-offers.ts).

import type { TfClassId } from "@renown/game-data";

export const TAUNT_SLOTS = 8;

const FILES = "/assets/renown/taunts/{class}";

/** Who a taunt is for, as its tag in the shop says. */
export type TauntReach = "class" | "all-class" | "partner";

export const TAUNT_REACH_LABELS: Readonly<Record<TauntReach, string>> = {
	"all-class": "All class",
	class: "Class taunt",
	partner: "Partner taunt",
};

export interface LobbyTaunt {
	/** Catalog items that grant it too: the pose it was first sold as. */
	alsoWith?: readonly string[];
	/** The classes that have it, for a taunt that is not for all nine. Its
	 * file is there for these classes only. */
	classes?: readonly TfClassId[];
	/** For a taunt where two mercs touch (game-data isTouchTaunt) whose two
	 * halves have files, "<id>-starter.glb" and "<id>-joiner.glb", for each
	 * of its classes: how far apart the two stand, in columns. Without it both
	 * play the opening move, face to face. */
	halves?: { apart: number };
	/** Its animation file; "{class}" stands for the merc's class. */
	file: string;
	id: string;
	/** Its item in the Mann Co. Catalog; none is free for everyone. */
	itemId?: string;
	/** One short line for the shop. */
	line: string;
	/** A dance that goes round: how many seconds it goes on in the lobby. */
	loops?: number;
	name: string;
	/** It is done with a prop (a banjo): its model, which rides the merc's own
	 * bones, is "<id>-prop.glb" beside the animation (lineup-stage-prop.ts). */
	prop?: true;
	reach: TauntReach;
	/** How long it plays before the merc stands again; 0 plays it whole. */
	seconds: number;
}

/** A taunt of the Mann Co. Catalog: its item is "taunt-<id>", its file
 * "<file or id>.glb", and it plays whole. */
function catalogTaunt({
	file,
	...taunt
}: Omit<LobbyTaunt, "file" | "itemId" | "seconds"> & {
	/** The file's name when it is not the id. */
	file?: string;
}): LobbyTaunt {
	return {
		...taunt,
		file: `${FILES}/${file ?? taunt.id}.glb`,
		itemId: `taunt-${taunt.id}`,
		seconds: 0,
	};
}

export const LOBBY_TAUNTS: readonly LobbyTaunt[] = [
	{
		file: `${FILES}/weapon.glb`,
		id: "weapon",
		line: "Your class's own taunt with the weapon in its hands.",
		name: "Class taunt",
		reach: "class",
		seconds: 0,
	},
	catalogTaunt({
		// The pose and the taunt were one purchase, and still are.
		alsoWith: ["pose-schadenfreude"],
		file: "laugh",
		id: "schadenfreude",
		line: "Point and laugh. Works on every class.",
		name: "Schadenfreude",
		reach: "all-class",
	}),
	// TF2's taunts (exported 1 Dec 2026, TF2 build 11278981).
	// A partner taunt plays its opening move; in a party another merc can join
	// it, and both do it together (use-party-taunts.ts). None has files for its
	// two halves yet (`halves`).
	catalogTaunt({
		id: "commending-clap",
		line: "A slow, approving clap for a job well done.",
		name: "Commending Clap",
		reach: "all-class",
	}),
	catalogTaunt({
		id: "conga",
		line: "Start a conga line. Anyone can join in.",
		loops: 8,
		name: "Conga",
		reach: "partner",
	}),
	catalogTaunt({
		id: "flippin-awesome",
		line: "Hold out your hands for a teammate to flip you.",
		name: "Flippin' Awesome",
		reach: "partner",
	}),
	catalogTaunt({
		id: "kazotsky-kick",
		line: "Squat, kick, repeat. As long as you like.",
		loops: 8,
		name: "Kazotsky Kick",
		reach: "partner",
	}),
	catalogTaunt({
		id: "mannrobics",
		line: "Aerobics, Mann Co. style. Leg warmers not included.",
		loops: 8,
		name: "Mannrobics",
		reach: "partner",
	}),
	catalogTaunt({
		id: "mourning-mercs",
		line: "A quiet moment for the fallen.",
		name: "Mourning Mercs",
		reach: "all-class",
	}),
	// This one and the ones with a prop are titan.tf's clips and models
	// (1 Jan 2027).
	catalogTaunt({
		id: "no-sweat",
		line: "Wipe your brow and shake it off. That was easy.",
		name: "No Sweat!",
		reach: "all-class",
	}),
	catalogTaunt({
		id: "rock-paper-scissors",
		line: "Settle it the old way, best of one.",
		name: "Rock, Paper, Scissors",
		reach: "partner",
	}),
	catalogTaunt({
		id: "skullcracker",
		line: "Offer a headbutt. Bring a hard skull.",
		name: "Skullcracker",
		reach: "partner",
	}),
	catalogTaunt({
		id: "square-dance",
		line: "Grab a partner and do-si-do.",
		name: "Square Dance",
		reach: "partner",
	}),
	catalogTaunt({
		id: "critical-fail",
		line: "Trip over nothing, in front of everyone.",
		name: "The Critical Fail",
		reach: "all-class",
	}),
	catalogTaunt({
		id: "directors-vision",
		line: "Frame the shot with your fingers.",
		name: "The Director's Vision",
		reach: "all-class",
	}),
	catalogTaunt({
		id: "fist-bump",
		line: "Hold out a fist and wait for one back.",
		name: "The Fist Bump",
		reach: "partner",
	}),
	catalogTaunt({
		id: "high-five",
		line: "Hand up. Leave nobody hanging.",
		name: "The High Five!",
		reach: "partner",
	}),
	catalogTaunt({
		id: "scaredy-cat",
		line: "Jump out of your skin at nothing.",
		name: "The Scaredy-Cat!",
		reach: "all-class",
	}),
	catalogTaunt({
		id: "unleashed-rage",
		line: "Let it all out.",
		name: "Unleashed Rage",
		reach: "all-class",
	}),
	catalogTaunt({
		classes: ["engineer"],
		id: "dueling-banjo",
		line: "Pull up a hay bale and pick a tune.",
		name: "The Dueling Banjo",
		prop: true,
		reach: "class",
	}),
	catalogTaunt({
		classes: ["heavy"],
		id: "bear-hug",
		line: "Arms wide for a big Heavy hug.",
		name: "Bear Hug",
		reach: "partner",
	}),
	catalogTaunt({
		classes: ["heavy"],
		id: "proletariat-posedown",
		line: "Flex for the workers of the world.",
		name: "The Proletariat Posedown",
		reach: "class",
	}),
	catalogTaunt({
		classes: ["heavy"],
		id: "russian-arms-race",
		line: "Show off the arms that carry the minigun.",
		name: "The Russian Arms Race",
		reach: "class",
	}),
	catalogTaunt({
		classes: ["heavy"],
		id: "ring-king",
		line: "Hoist the belt. The champion is here.",
		name: "Ring King",
		prop: true,
		reach: "class",
	}),
	catalogTaunt({
		classes: ["medic"],
		id: "meet-the-medic",
		line: "The Medic's own showstopper.",
		name: "The Meet the Medic",
		reach: "class",
	}),
	catalogTaunt({
		classes: ["medic"],
		id: "results-are-in",
		line: "Hold up the X-ray. It is bad news, for them.",
		name: "Results Are In",
		prop: true,
		reach: "class",
	}),
	catalogTaunt({
		classes: ["pyro"],
		id: "sear-you-later",
		line: "Say goodbye the Pyro way.",
		name: "Sear You Later",
		reach: "class",
	}),
	catalogTaunt({
		classes: ["pyro"],
		id: "headcase",
		line: "Lift the lid on tonight's special.",
		name: "The Headcase",
		prop: true,
		reach: "class",
	}),
	catalogTaunt({
		classes: ["scout"],
		id: "battin-a-thousand",
		line: "Toss a ball and swing for the fences.",
		name: "Battin' a Thousand",
		reach: "class",
	}),
	catalogTaunt({
		classes: ["scout"],
		id: "showrunners-spirit",
		line: "A Scout showstopper.",
		name: "Showrunner's Spirit",
		reach: "class",
	}),
	catalogTaunt({
		classes: ["scout"],
		id: "boston-breakdance",
		line: "Breakdancing, Boston style.",
		name: "The Boston Breakdance",
		reach: "class",
	}),
	catalogTaunt({
		classes: ["scout"],
		id: "carlton",
		line: "The Scout's smoothest moves.",
		name: "The Carlton",
		reach: "class",
	}),
	catalogTaunt({
		classes: ["scout"],
		id: "foul-play",
		line: "Blow the whistle and show them a red card.",
		name: "Foul Play",
		prop: true,
		reach: "class",
	}),
	catalogTaunt({
		classes: ["sniper"],
		id: "didgeridrongo",
		line: "Sit down and play a song of the outback.",
		name: "Didgeridrongo",
		prop: true,
		reach: "class",
	}),
	catalogTaunt({
		classes: ["sniper"],
		id: "i-see-you",
		line: "Two fingers to the eyes, then at them.",
		name: "I See You",
		reach: "class",
	}),
	catalogTaunt({
		classes: ["soldier"],
		id: "neck-snap",
		line: "A Soldier partner taunt with a nasty finish.",
		name: "Neck Snap",
		reach: "partner",
	}),
	catalogTaunt({
		classes: ["soldier"],
		id: "soldiers-requiem",
		line: "Bring your own gravestone, then salute it.",
		name: "Soldier's Requiem",
		prop: true,
		reach: "class",
	}),
	catalogTaunt({
		classes: ["spy"],
		id: "buy-a-life",
		line: "Count out the cash. They clearly need it.",
		name: "Buy a Life",
		prop: true,
		reach: "class",
	}),
	catalogTaunt({
		classes: ["spy"],
		id: "disco-fever",
		line: "The Spy takes the dance floor.",
		name: "Disco Fever",
		reach: "class",
	}),
];

export const BY_ID: ReadonlyMap<string, LobbyTaunt> = new Map(
	LOBBY_TAUNTS.map((taunt) => [taunt.id, taunt])
);

export function lobbyTaunt(id: string | null | undefined): LobbyTaunt | null {
	return (id ? BY_ID.get(id) : null) ?? null;
}

/** The class's own taunt: every class has it, and it is free. */
export const CLASS_TAUNT = LOBBY_TAUNTS[0] as LobbyTaunt;

/** A taunt of a list by its id. The list is LOBBY_TAUNTS everywhere on the
 * site; a test gives its own to try a taunt that is not listed yet. */
export function tauntIn(
	taunts: readonly LobbyTaunt[],
	id: string | null | undefined
): LobbyTaunt | null {
	return (id ? taunts.find((taunt) => taunt.id === id) : null) ?? null;
}

/** Catalog item ids a merc owns, as a set or a list. */
export type Owned = ReadonlySet<string> | readonly string[];

/** `owned` as a set, for many lookups. */
export function ownedSet(owned: Owned): ReadonlySet<string> {
	return owned instanceof Set ? owned : new Set(owned);
}

/** True for a merc who owns `owned` (Catalog item ids). */
export function ownsTaunt(taunt: LobbyTaunt, owned: Owned = []): boolean {
	if (taunt.itemId === undefined) {
		return true;
	}
	const has = ownedSet(owned);
	return (
		has.has(taunt.itemId) ||
		(taunt.alsoWith ?? []).some((itemId) => has.has(itemId))
	);
}
