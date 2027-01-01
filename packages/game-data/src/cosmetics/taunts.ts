// The taunts of the Catalog: TF2's own taunts the site has an animation for.
// Each has an item of kind "taunt" ("taunt-conga"); the lobby's list
// (apps/web/src/components/lobby/taunts.ts) holds its file and how it plays.
//
// A merc has a taunt by buying its item, or by having TF2's own item for it
// (`defindex`, the item's number in TF2's schema) in their TF2 backpack.
//
// Money rule: taunts are TF2's own animations, so Australium bars only, never
// dollars.

import { bars } from "./builders";
import type { CosmeticItem } from "./types";

interface TauntRow {
	blurb: string;
	/** The classes that have it; none means all nine. */
	classes?: readonly string[];
	defindex: number;
	id: string;
	name: string;
	/** Two mercs do it together. */
	partner?: boolean;
	/** A partner taunt where the two touch: one starts, one joins, no third. */
	touch?: boolean;
}

/** Bars: a taunt of one class, one of every class, one for two mercs. */
const ONE_CLASS = 27;
const ALL_CLASS = 36;
const PARTNER = 45;

const ROWS: readonly TauntRow[] = [
	{
		blurb: "Point and laugh. Works on every class.",
		defindex: 463,
		id: "schadenfreude",
		name: "The Schadenfreude",
	},
	{
		blurb: "A slow, approving clap for a job well done.",
		defindex: 31467,
		id: "commending-clap",
		name: "Commending Clap",
	},
	{
		blurb: "Start a conga line. Anyone can join in.",
		defindex: 1118,
		id: "conga",
		name: "Conga",
		partner: true,
	},
	{
		blurb: "Hold out your hands for a teammate to flip you.",
		defindex: 1107,
		id: "flippin-awesome",
		name: "Flippin' Awesome",
		partner: true,
		touch: true,
	},
	{
		blurb: "Squat, kick, repeat. As long as you like.",
		defindex: 1157,
		id: "kazotsky-kick",
		name: "Kazotsky Kick",
		partner: true,
	},
	{
		blurb: "Aerobics, Mann Co. style. Leg warmers not included.",
		defindex: 1162,
		id: "mannrobics",
		name: "Mannrobics",
		partner: true,
	},
	{
		blurb: "A quiet moment for the fallen.",
		defindex: 31413,
		id: "mourning-mercs",
		name: "Mourning Mercs",
	},
	{
		blurb: "Wipe your brow and shake it off. That was easy.",
		defindex: 31660,
		id: "no-sweat",
		name: "No Sweat!",
	},
	{
		blurb: "Settle it the old way, best of one.",
		defindex: 1110,
		id: "rock-paper-scissors",
		name: "Rock, Paper, Scissors",
		partner: true,
		touch: true,
	},
	{
		blurb: "Offer a headbutt. Bring a hard skull.",
		defindex: 1111,
		id: "skullcracker",
		name: "Skullcracker",
		partner: true,
		touch: true,
	},
	{
		blurb: "Grab a partner and do-si-do.",
		defindex: 1106,
		id: "square-dance",
		name: "Square Dance",
		partner: true,
	},
	{
		blurb: "Trip over nothing, in front of everyone.",
		defindex: 31577,
		id: "critical-fail",
		name: "The Critical Fail",
	},
	{
		blurb: "Frame the shot with your fingers.",
		defindex: 438,
		id: "directors-vision",
		name: "The Director's Vision",
	},
	{
		blurb: "Hold out a fist and wait for one back.",
		defindex: 31162,
		id: "fist-bump",
		name: "The Fist Bump",
		partner: true,
		touch: true,
	},
	{
		blurb: "Hand up. Leave nobody hanging.",
		defindex: 167,
		id: "high-five",
		name: "The High Five!",
		partner: true,
		touch: true,
	},
	{
		blurb: "Jump out of your skin at nothing.",
		defindex: 31288,
		id: "scaredy-cat",
		name: "The Scaredy-Cat!",
	},
	{
		blurb: "Let it all out.",
		defindex: 31441,
		id: "unleashed-rage",
		name: "Unleashed Rage",
	},
	{
		blurb: "Pull up a hay bale and pick a tune.",
		classes: ["engineer"],
		defindex: 30842,
		id: "dueling-banjo",
		name: "The Dueling Banjo",
	},
	{
		blurb: "Arms wide for a big Heavy hug.",
		classes: ["heavy"],
		defindex: 31519,
		id: "bear-hug",
		name: "Bear Hug",
		partner: true,
		touch: true,
	},
	{
		blurb: "Flex for the workers of the world.",
		classes: ["heavy"],
		defindex: 30616,
		id: "proletariat-posedown",
		name: "The Proletariat Posedown",
	},
	{
		blurb: "Show off the arms that carry the minigun.",
		classes: ["heavy"],
		defindex: 30843,
		id: "russian-arms-race",
		name: "The Russian Arms Race",
	},
	{
		blurb: "Hoist the belt. The champion is here.",
		classes: ["heavy"],
		defindex: 31547,
		id: "ring-king",
		name: "Ring King",
	},
	{
		blurb: "The Medic's own showstopper.",
		classes: ["medic"],
		defindex: 477,
		id: "meet-the-medic",
		name: "The Meet the Medic",
	},
	{
		blurb: "Hold up the X-ray. It is bad news, for them.",
		classes: ["medic"],
		defindex: 1109,
		id: "results-are-in",
		name: "Results Are In",
	},
	{
		blurb: "Say goodbye the Pyro way.",
		classes: ["pyro"],
		defindex: 31634,
		id: "sear-you-later",
		name: "Sear You Later",
	},
	{
		blurb: "Lift the lid on tonight's special.",
		classes: ["pyro"],
		defindex: 30876,
		id: "headcase",
		name: "The Headcase",
	},
	{
		blurb: "Toss a ball and swing for the fences.",
		classes: ["scout"],
		defindex: 1117,
		id: "battin-a-thousand",
		name: "Battin' a Thousand",
	},
	{
		blurb: "A Scout showstopper.",
		classes: ["scout"],
		defindex: 31632,
		id: "showrunners-spirit",
		name: "Showrunner's Spirit",
	},
	{
		blurb: "Breakdancing, Boston style.",
		classes: ["scout"],
		defindex: 30572,
		id: "boston-breakdance",
		name: "The Boston Breakdance",
	},
	{
		blurb: "The Scout's smoothest moves.",
		classes: ["scout"],
		defindex: 1168,
		id: "carlton",
		name: "The Carlton",
	},
	{
		blurb: "Blow the whistle and show them a red card.",
		classes: ["scout"],
		defindex: 31414,
		id: "foul-play",
		name: "Foul Play",
	},
	{
		blurb: "Sit down and play a song of the outback.",
		classes: ["sniper"],
		defindex: 30839,
		id: "didgeridrongo",
		name: "Didgeridrongo",
	},
	{
		blurb: "Two fingers to the eyes, then at them.",
		classes: ["sniper"],
		defindex: 1116,
		id: "i-see-you",
		name: "I See You",
	},
	{
		blurb: "A Soldier partner taunt with a nasty finish.",
		classes: ["soldier"],
		defindex: 31381,
		id: "neck-snap",
		name: "Neck Snap",
		partner: true,
		touch: true,
	},
	{
		blurb: "Bring your own gravestone, then salute it.",
		classes: ["soldier"],
		defindex: 30673,
		id: "soldiers-requiem",
		name: "Soldier's Requiem",
	},
	{
		blurb: "Count out the cash. They clearly need it.",
		classes: ["spy"],
		defindex: 1108,
		id: "buy-a-life",
		name: "Buy a Life",
	},
	{
		blurb: "The Spy takes the dance floor.",
		classes: ["spy"],
		defindex: 30762,
		id: "disco-fever",
		name: "Disco Fever",
	},
];

const ITEM = "taunt-";

function priceOf(row: TauntRow): number {
	if (row.partner) {
		return PARTNER;
	}
	return row.classes ? ONE_CLASS : ALL_CLASS;
}

export const taunts: CosmeticItem[] = ROWS.map((row) => ({
	blurb: row.blurb,
	...(row.classes ? { classes: row.classes } : {}),
	id: `${ITEM}${row.id}`,
	kind: "taunt",
	name: `Taunt: ${row.name}`,
	quality: "unique",
	source: bars(priceOf(row)),
}));

/** Each class's own weapon taunt: free, and no item. */
export const CLASS_TAUNT_ID = "weapon";

/** Items that grant a taunt too: the pose it was first sold as. */
export const TAUNT_ALSO_WITH: Readonly<Record<string, readonly string[]>> = {
	schadenfreude: ["pose-schadenfreude"],
};

const BY_ID: ReadonlyMap<string, TauntRow> = new Map(
	ROWS.map((row) => [row.id, row])
);
const BY_DEFINDEX: ReadonlyMap<number, string> = new Map(
	ROWS.map((row) => [row.defindex, `${ITEM}${row.id}`])
);

/** True for a taunt id: "conga", or the class's own ("weapon"). */
export function isTauntId(id: unknown): id is string {
	return typeof id === "string" && (id === CLASS_TAUNT_ID || BY_ID.has(id));
}

/** True for a taunt two mercs do together. */
export function isPartnerTaunt(id: string): boolean {
	return BY_ID.get(id)?.partner === true;
}

/** True for a partner taunt where the two mercs touch (the High Five): they
 * stand face to face, and only one merc can join it. */
export function isTouchTaunt(id: string): boolean {
	return BY_ID.get(id)?.touch === true;
}

/** The Catalog items of TF2's own taunt items, by their schema numbers.
 * Numbers that are no taunt of ours are left out. */
export function tauntItemsOf(defindexes: Iterable<number>): string[] {
	const items = new Set<string>();
	for (const defindex of defindexes) {
		const item = BY_DEFINDEX.get(defindex);
		if (item) {
			items.add(item);
		}
	}
	return [...items].sort();
}

/** Whether a merc with these items has a taunt. */
export function hasTaunt(id: string, items: ReadonlySet<string>): boolean {
	return (
		id === CLASS_TAUNT_ID ||
		(BY_ID.has(id) &&
			(items.has(`${ITEM}${id}`) ||
				(TAUNT_ALSO_WITH[id] ?? []).some((item) => items.has(item))))
	);
}

/** The slots of the taunt bar, as TF2's own taunt loadout. */
export const TAUNT_BAR_SLOTS = 8;

/** Where a merc put their taunts: who stands where, what was taken off, and
 * the taunt played on a won end screen. */
export interface TauntBarChoice {
	off: string[];
	slots: (string | null)[];
	victory?: string;
}

/** A taunt bar with anything that is no taunt dropped; null when it is none. */
export function cleanTauntBarChoice(value: unknown): TauntBarChoice | null {
	if (value === null || typeof value !== "object" || Array.isArray(value)) {
		return null;
	}
	const { off, slots, victory } = value as Record<string, unknown>;
	if (!(Array.isArray(off) && Array.isArray(slots))) {
		return null;
	}
	return {
		off: [...new Set(off.filter(isTauntId))],
		slots: slots
			.slice(0, TAUNT_BAR_SLOTS)
			.map((id: unknown) => (isTauntId(id) ? id : null)),
		...(isTauntId(victory) ? { victory } : {}),
	};
}
