// A player's real TF2 loadout, read from their Steam backpack.
//
// Steam's IEconItems_440/GetPlayerItems lists every item in a backpack, and
// each equipped item says which classes wear it and in which loadout slot:
// "equipped": [{ "class": 3, "slot": 7 }]. That is the loadout the player set
// in TF2 itself, so the site can dress the 3D merc exactly as they play.
//
// The API fetches the backpack (it needs the Steam key), turns it into a
// TfLoadout here, and serves only that: no item ids, no trade data. A private
// backpack answers status 15 and gives no loadout.
//
// The site turns definition indexes into names, models and icons with the
// catalog that tools/tf-items.ts writes from TF2's items_game.txt.

// The nine class ids are defined once, in live-match.ts.
import type { TfClassId } from "./live-match";
import {
	bitsAsFloat,
	floatAsBits,
	strangeFromBackpack,
	type TfStrangeCounter,
} from "./tf-strange";

/** Steam's class numbers in "equipped". */
export const TF_CLASS_BY_STEAM: Readonly<Record<number, TfClassId>> = {
	1: "scout",
	2: "sniper",
	3: "soldier",
	4: "demoman",
	5: "medic",
	6: "heavy",
	7: "pyro",
	8: "spy",
	9: "engineer",
};

/** TF2's loadout positions, the "slot" in "equipped". Taunts and the action
 * slot are left out: they are not worn. */
export const TF_LOADOUT_POSITIONS: Readonly<Record<number, TfPosition>> = {
	0: "primary",
	1: "secondary",
	2: "melee",
	4: "building",
	5: "pda",
	6: "pda2",
	7: "head",
	8: "misc",
	10: "misc2",
};

/** The worn positions, in the order a class loadout lists them. */
export const TF_POSITIONS = [
	"primary",
	"secondary",
	"melee",
	"pda",
	"pda2",
	"building",
	"head",
	"misc",
	"misc2",
] as const;

export type TfPosition = (typeof TF_POSITIONS)[number];

/** Items in position order, primary first and the last cosmetic last. */
export function sortByPosition<Item extends { position: TfPosition }>(
	items: Item[]
): Item[] {
	return items.sort(
		(a, b) =>
			TF_POSITIONS.indexOf(a.position) - TF_POSITIONS.indexOf(b.position)
	);
}

/** TF2 shows at most 40 characters of a custom name. */
export const TF_CUSTOM_NAME_LENGTH = 40;

// Control characters have no place in a name shown on the site.
const CONTROL_CHARACTERS = /\p{Cc}/gu;

/**
 * A custom name as the site shows it: no control characters, trimmed, and at
 * most 40 UTF-16 units, cut between characters so an emoji is never split.
 * Undefined when nothing is left.
 */
export function cleanCustomName(name: string): string | undefined {
	let kept = "";
	for (const character of name.replace(CONTROL_CHARACTERS, "").trim()) {
		if (kept.length + character.length > TF_CUSTOM_NAME_LENGTH) {
			break;
		}
		kept += character;
	}
	return kept.trim() || undefined;
}

export const TF_COSMETIC_POSITIONS: readonly TfPosition[] = [
	"head",
	"misc",
	"misc2",
];

/** TF2's item qualities, by the number Steam sends. */
export const TF_QUALITIES: Readonly<
	Record<number, { color: string; label: string }>
> = {
	0: { color: "#b2b2b2", label: "Normal" },
	1: { color: "#4d7455", label: "Genuine" },
	3: { color: "#476291", label: "Vintage" },
	5: { color: "#8650ac", label: "Unusual" },
	6: { color: "#ffd700", label: "Unique" },
	7: { color: "#70b04a", label: "Community" },
	8: { color: "#a50f79", label: "Valve" },
	9: { color: "#70b04a", label: "Self-Made" },
	11: { color: "#cf6a32", label: "Strange" },
	13: { color: "#38f3ab", label: "Haunted" },
	14: { color: "#aa0000", label: "Collector's" },
	15: { color: "#fafafa", label: "Decorated Weapon" },
};

/** The Decorated Weapon quality: a weapon skinned by a war paint. */
export const TF_QUALITY_DECORATED = 15;

/**
 * The five wears of a decorated weapon, as TF2 writes them after its name,
 * by the wear's step: Steam's texture wear 0.2 is step 1, 1.0 is step 5.
 */
export const TF_WEARS: Readonly<Record<number, string>> = {
	1: "Factory New",
	2: "Minimal Wear",
	3: "Field-Tested",
	4: "Well-Worn",
	5: "Battle Scarred",
};

/** TF2's killstreak sheens, by the id Steam stores for one (attribute
 * 2014), as the item's card names them: "Sheen: Hot Rod". */
export const TF_SHEENS: Readonly<Record<number, string>> = {
	1: "Team Shine",
	2: "Deadly Daffodil",
	3: "Manndarin",
	4: "Mean Green",
	5: "Agonizing Emerald",
	6: "Villainous Violet",
	7: "Hot Rod",
};

/** One worn item. Colours are 0xRRGGBB numbers, as TF2 stores them. */
export interface TfWornItem {
	australium?: boolean;
	customName?: string;
	defindex: number;
	/** Unusual effect id (a name in the catalog's effects.json). */
	effect?: number;
	/** Killstreak tier 1 to 3, and the sheen colour id. */
	killstreak?: number;
	/** Paint: RED team colour (or the one colour of a plain paint). */
	paint?: number;
	/** Team paints: the BLU colour. */
	paintBlu?: number;
	position: TfPosition;
	quality: number;
	/** The sheen Renown puts on it, 1 to 7 (weapon-sheens.ts): never on an
	 * item with a killstreak kit of its own. */
	renownSheen?: number;
	sheen?: number;
	/** A Strange item's counters (tf-strange.ts), its own first, then its
	 * Strange parts. */
	strange?: TfStrangeCounter[];
	/** The item's style, when it has more than one. */
	style?: number;
	/** A decorated weapon's war paint: TF2's paint kit number (a name in the
	 * catalog's paintkits.json). */
	warPaint?: number;
	/** A decorated weapon's wear, 1 (Factory New) to 5 (Battle Scarred). */
	wear?: number;
}

export type TfClassLoadout = TfWornItem[];

export interface TfLoadout {
	/** Equipped items per class, in loadout position order. */
	classes: Partial<Record<TfClassId, TfClassLoadout>>;
	/** When the backpack was read, ISO time. */
	fetchedAt: string;
	/** True when the backpack is private: no loadout to show. */
	private: boolean;
}

/** The parts of a GetPlayerItems item this reads. */
export interface SteamBackpackItem {
	attributes?: {
		defindex: number;
		float_value?: number;
		value?: number | string;
	}[];
	custom_name?: string;
	defindex: number;
	equipped?: { class: number; slot: number }[];
	quality?: number;
	style?: number;
}

export interface SteamBackpackAnswer {
	result?: { items?: SteamBackpackItem[]; status?: number };
}

const ATTR_PAINT = 142;
const ATTR_PAINT_BLU = 261;
const ATTR_EFFECT = 134;
const ATTR_KILLSTREAK = 2025;
const ATTR_SHEEN = 2014;
const ATTR_AUSTRALIUM = 2027;
const ATTR_WEAR = 725;
const ATTR_WAR_PAINT = 834;

/** TF2 has paint kits 0 to a few hundred; this is far past the last. */
const WAR_PAINT_LIMIT = 65_535;

function attribute(item: SteamBackpackItem, id: number): number | undefined {
	const found = item.attributes?.find((entry) => entry.defindex === id);
	if (!found) {
		return;
	}
	const value =
		typeof found.float_value === "number"
			? found.float_value
			: Number(found.value);
	return Number.isFinite(value) ? value : undefined;
}

/**
 * A decorated weapon's wear as its step 1 to 5. Steam sends the texture wear
 * 0.2, 0.4, 0.6, 0.8 or 1.0; anything else is no wear.
 */
export function tfWearStep(wear: number | undefined): number | undefined {
	if (wear === undefined) {
		return;
	}
	const step = Math.round(wear * 5);
	return TF_WEARS[step] && Math.abs(wear * 5 - step) < 0.05 ? step : undefined;
}

function isWarPaint(kit: number): boolean {
	return Number.isInteger(kit) && kit >= 0 && kit <= WAR_PAINT_LIMIT;
}

/**
 * The war paint on a backpack item: TF2's paint kit number. Steam stores it
 * as a whole number, so it is read from `value`; the `float_value` beside it
 * is the same bits read as a float. Either one is turned back when the other
 * is missing or holds the float's bits.
 */
function warPaint(item: SteamBackpackItem): number | undefined {
	const found = item.attributes?.find(
		(entry) => entry.defindex === ATTR_WAR_PAINT
	);
	if (!found) {
		return;
	}
	const hasValue = found.value !== undefined && found.value !== "";
	const value = hasValue ? Number(found.value) : Number.NaN;
	const candidates = [
		value,
		Number.isInteger(value) && value >= 0 && value <= 0xff_ff_ff_ff
			? bitsAsFloat(value)
			: Number.NaN,
		typeof found.float_value === "number"
			? floatAsBits(found.float_value)
			: Number.NaN,
	];
	return candidates.find(isWarPaint);
}

/** Steam's backpack answer as the loadout each class wears. */
export function loadoutFromBackpack(
	answer: SteamBackpackAnswer,
	now = new Date()
): TfLoadout {
	const status = answer.result?.status;
	const out: TfLoadout = {
		classes: {},
		fetchedAt: now.toISOString(),
		private: status === 15,
	};
	if (status !== 1) {
		return out;
	}
	for (const item of answer.result?.items ?? []) {
		for (const slot of item.equipped ?? []) {
			const classId = TF_CLASS_BY_STEAM[slot.class];
			const position = TF_LOADOUT_POSITIONS[slot.slot];
			if (!(classId && position)) {
				continue;
			}
			const worn: TfWornItem = {
				defindex: item.defindex,
				position,
				quality: item.quality ?? 6,
			};
			const paint = attribute(item, ATTR_PAINT);
			if (paint !== undefined && paint > 1) {
				worn.paint = Math.round(paint);
				const blu = attribute(item, ATTR_PAINT_BLU);
				if (blu !== undefined && blu > 1 && Math.round(blu) !== worn.paint) {
					worn.paintBlu = Math.round(blu);
				}
			}
			const effect = attribute(item, ATTR_EFFECT);
			if (effect !== undefined && effect > 0) {
				worn.effect = Math.round(effect);
			}
			const killstreak = attribute(item, ATTR_KILLSTREAK);
			if (killstreak !== undefined && killstreak > 0) {
				worn.killstreak = Math.round(killstreak);
				const sheen = attribute(item, ATTR_SHEEN);
				if (sheen !== undefined && sheen > 0) {
					worn.sheen = Math.round(sheen);
				}
			}
			if ((attribute(item, ATTR_AUSTRALIUM) ?? 0) > 0) {
				worn.australium = true;
			}
			if (typeof item.style === "number" && item.style > 0) {
				worn.style = item.style;
			}
			const kit = warPaint(item);
			if (kit !== undefined) {
				worn.warPaint = kit;
			}
			const wear = tfWearStep(attribute(item, ATTR_WEAR));
			if (wear !== undefined) {
				worn.wear = wear;
			}
			const strange = strangeFromBackpack(item);
			if (strange) {
				worn.strange = strange;
			}
			const customName = item.custom_name && cleanCustomName(item.custom_name);
			if (customName) {
				worn.customName = customName;
			}
			const list = out.classes[classId] ?? [];
			// One item per position; a broken backpack may list two.
			if (!list.some((entry) => entry.position === position)) {
				list.push(worn);
			}
			out.classes[classId] = list;
		}
	}
	for (const list of Object.values(out.classes)) {
		if (list) {
			sortByPosition(list);
		}
	}
	return out;
}

/** A paint as a CSS colour. */
export function tfPaintCss(paint: number): string {
	return `#${paint.toString(16).padStart(6, "0")}`;
}
