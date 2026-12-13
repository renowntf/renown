// What a Loadout tile's item card says about a TF2 item, with no React: the
// lines TF2's own item card shows under the name, in its order. The quality,
// then a Strange item's rank line and its Strange parts, then a decorated
// weapon's war paint and wear, then the killstreak and its sheen, then a
// hat's unusual effect and paint. The names come from the game's data
// (TF_QUALITIES, TF_WEARS, TF_SHEENS, tf-strange.ts, paintkits.json).

import type { TfWornItem } from "@renown/game-data";
import {
	TF_QUALITIES,
	TF_QUALITY_DECORATED,
	TF_SHEENS,
	TF_WEARS,
	tfItemTypeName,
	tfStrangeCount,
	tfStrangeRank,
	tfStrangeTypeName,
} from "@renown/game-data";

import { type PaintKits, warPaintName } from "./use-paint-kits";

/** One line of the card. */
export interface ItemFact {
	/** True when the item's name already says it ("Strange", the wear), so a
	 * phone tile, which shows the lines under the name, leaves it out. */
	inName: boolean;
	/** The word before the colon; none for a line that is one word. */
	label?: string;
	text: string;
	/** "quality" reads in the item's colour, "unusual" in TF2's purple,
	 * "strange" in TF2's Strange orange. */
	tone?: "quality" | "strange" | "unusual";
}

/** Qualities TF2 leaves out of an item's name (as tfItemTitle does). */
const UNNAMED = new Set([0, 6, TF_QUALITY_DECORATED]);

/** Qualities with no line on the card: TF2's plain items say nothing. */
const UNSAID = new Set([0, 6]);

/** TF2 names items "The Direct Hit"; its card's type line drops "The". */
const LEADING_THE = /^The /;

/**
 * A Strange item's lines as TF2 writes them: "Hale's Own Rocket Launcher -
 * Kills: 8,500" for its own counter, then "Robots Destroyed: 56" for each
 * Strange part. A counter of a type TF2 has no name for is left out.
 */
function strangeFacts(item: TfWornItem, itemName?: string): ItemFact[] {
	const [own, ...parts] = item.strange ?? [];
	const facts: ItemFact[] = [];
	const ownType = own ? tfStrangeTypeName(own.type) : undefined;
	const rank = own ? tfStrangeRank(own) : undefined;
	const itemType =
		tfItemTypeName(item.defindex) ?? itemName?.replace(LEADING_THE, "");
	if (own && ownType && rank && itemType) {
		facts.push({
			inName: false,
			text: `${rank} ${itemType} - ${ownType}: ${tfStrangeCount(own.count)}`,
			tone: "strange",
		});
	}
	for (const part of parts) {
		const label = tfStrangeTypeName(part.type);
		if (label) {
			facts.push({
				inName: false,
				label,
				text: tfStrangeCount(part.count),
				tone: "strange",
			});
		}
	}
	return facts;
}

/**
 * The card's lines for a worn item, in TF2's order. A custom name hides
 * everything else from the title, so then the real item's own title comes
 * first and no line counts as said by the name.
 */
export function itemFacts(
	item: TfWornItem | undefined,
	extra: {
		/** The item's TF2 title without its custom name. */
		baseTitle?: string;
		effect?: string;
		/** The item's name in TF2's schema, for a Strange line when TF2 gives
		 * the item no type of its own. */
		itemName?: string;
		paintKits?: PaintKits;
		paintName?: string;
	} = {}
): ItemFact[] {
	if (!item) {
		return [];
	}
	const named = !item.customName;
	const facts: ItemFact[] = [];
	if (item.customName && extra.baseTitle) {
		facts.push({ inName: false, text: extra.baseTitle });
	}
	const quality = TF_QUALITIES[item.quality];
	if (quality && !UNSAID.has(item.quality)) {
		facts.push({
			inName: named && !UNNAMED.has(item.quality),
			text: quality.label,
			tone: "quality",
		});
	}
	facts.push(...strangeFacts(item, extra.itemName));
	const warPaint = warPaintName(item, extra.paintKits);
	if (warPaint) {
		facts.push({ inName: named, label: "War paint", text: warPaint });
	}
	const wear = item.wear === undefined ? undefined : TF_WEARS[item.wear];
	if (wear) {
		facts.push({ inName: named, label: "Wear", text: wear });
	}
	if ((item.killstreak ?? 0) > 0) {
		facts.push({ inName: named, text: "Killstreaks active" });
	}
	const sheen = item.sheen === undefined ? undefined : TF_SHEENS[item.sheen];
	if (sheen) {
		facts.push({ inName: false, label: "Sheen", text: sheen });
	}
	if (extra.effect) {
		facts.push({
			inName: false,
			label: "Unusual effect",
			text: extra.effect,
			tone: "unusual",
		});
	}
	if (extra.paintName) {
		facts.push({ inName: false, label: "Paint", text: extra.paintName });
	}
	return facts;
}
