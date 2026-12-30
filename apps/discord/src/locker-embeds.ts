import {
	COSMETIC_SLOTS,
	type CosmeticItem,
	type CosmeticSlot,
	cosmeticItem,
	formatBars,
} from "@renown/game-data";

import { cardUrl } from "./card-request";
import { SLOT_LABELS } from "./commands";
import type { LockerView } from "./data";
import { EMBED_LIMITS, type Embed } from "./discord-api";
import {
	COLORS,
	clip,
	loadoutLink,
	plain,
	qualityColor,
	siteLink,
} from "./style";

// The Locker in Discord: what a merc wears and the items they earned, as a
// card with the item art the site shows (public/assets/renown). Bought items
// and bar balances stay off it, as on the site's public answers.

const QUALITY_PREFIX: Readonly<Record<string, string>> = {
	collectors: "Collector's ",
	genuine: "Genuine ",
	haunted: "Haunted ",
	strange: "Strange ",
	unique: "",
	unusual: "Unusual ",
	vintage: "Vintage ",
};

/** An item's name as TF2 shows it: a hat's quality first, unless Unique. */
export function itemName(item: CosmeticItem): string {
	const prefix =
		item.kind === "hat" ? (QUALITY_PREFIX[item.quality] ?? "") : "";
	return item.name.startsWith(prefix.trim())
		? item.name
		: `${prefix}${item.name}`;
}

function itemsOf(ids: readonly string[]): CosmeticItem[] {
	return ids.flatMap((id) => {
		const item = cosmeticItem(id);
		return item ? [item] : [];
	});
}

/** The picture to show: the hat worn, else any worn or earned item art. */
function artOf(
	view: LockerView,
	earned: readonly CosmeticItem[]
): string | undefined {
	const worn = itemsOf(
		Object.values(view.equipped).filter((id): id is string => Boolean(id))
	);
	const hat = worn.find((item) => item.kind === "hat" && item.image);
	return (
		hat ??
		worn.find((item) => item.image) ??
		earned.find((item) => item.image)
	)?.image;
}

/** The Locker as a card (cards.ts) under one line: what the merc wears. */
export function lockerEmbed(view: LockerView, siteUrl: string): Embed {
	const earned = itemsOf(view.earned);
	const worn = itemsOf(
		COSMETIC_SLOTS.flatMap((slot) => {
			const id = view.equipped[slot];
			return id ? [id] : [];
		})
	);
	const art = artOf(view, earned);
	const hat = cosmeticItem(view.equipped.hat);
	return {
		color: hat ? qualityColor(hat.quality) : COLORS.gold,
		description: clip(
			worn.length > 0
				? `Wearing ${worn
						.slice(0, 3)
						.map((item) => `**${plain(itemName(item))}**`)
						.join(", ")}`
				: "Stock look: nothing equipped",
			EMBED_LIMITS.description
		),
		footer: { text: `${earned.length} earned | Renown Locker` },
		image: {
			url: cardUrl(
				siteUrl,
				{ kind: "locker", steamId: view.steamId },
				{ worn: worn.map((item) => item.id) }
			),
		},
		...(art ? { thumbnail: { url: siteLink(siteUrl, art) } } : {}),
		title: clip(`${plain(view.displayName)}: Locker`, EMBED_LIMITS.title),
		url: loadoutLink(siteUrl),
	};
}

/** The answer after /equip. */
export function equippedEmbed(item: CosmeticItem, siteUrl: string): Embed {
	return {
		color: qualityColor(item.quality),
		description: `Now wearing **${plain(itemName(item))}** (${SLOT_LABELS[item.kind as keyof typeof SLOT_LABELS] ?? item.kind}).`,
		...(item.image
			? { thumbnail: { url: siteLink(siteUrl, item.image) } }
			: {}),
		title: "Locker updated",
		url: loadoutLink(siteUrl, item.kind, item.id),
	};
}

/** The answer to /bars: the caller's own balance, linked to the store. */
export function barsEmbed(bars: number, siteUrl: string): Embed {
	return {
		color: COLORS.gold,
		description:
			bars > 0
				? `**${formatBars(bars)}** to spend in the Mann Co. Store.`
				: `**${formatBars(0)}** yet. Waves, missions and contracts earn them.`,
		title: "Your Australium bars",
		url: siteLink(siteUrl, "/mann-co"),
	};
}

/** The answer after /unequip: the emptied slot's Loadout shelf. */
export function unequippedEmbed(slot: CosmeticSlot, siteUrl: string): Embed {
	return {
		color: COLORS.tan,
		description: `${SLOT_LABELS[slot]} is empty now.`,
		title: "Locker updated",
		url: loadoutLink(siteUrl, slot),
	};
}
